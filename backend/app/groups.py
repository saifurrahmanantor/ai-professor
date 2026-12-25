"""Study groups: join by code, a shared chat, a weekly XP board, and the professor on request."""
import logging
import re
import secrets
import uuid
from typing import Annotated, Any

import openai
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from . import ai
from .config import Settings, get_settings
from .db import connection, ensure_user, to_json
from .limits import spend
from .security import Caller, caller, member

log = logging.getLogger("groups")
router = APIRouter(prefix="/api/groups")

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
Week = Annotated[str, Field(pattern=r"^\d{4}-\d\d-\d\d$")]
ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"  # no look-alikes
MAX_MEMBERS = 50


class NewGroup(BaseModel):
    name: Name
    member: Name


class JoinGroup(BaseModel):
    code: str = Field(min_length=4, max_length=12)
    member: Name


class Score(BaseModel):
    xp: int = Field(ge=0, le=100_000)
    week: Week
    member: Name


class NewMessage(BaseModel):
    body: str = Field(min_length=1, max_length=8_000)
    attachment: dict[str, Any] | None = None
    ask: bool = False
    language: str = Field(default="English", pattern=r"^[A-Za-z ]{2,30}$")


async def _member_name(c: AsyncConnection, gid: uuid.UUID, uid: str) -> str:
    name = (await c.execute(text("select name from group_members where group_id = :g and user_id = :u"), {"g": gid, "u": uid})).scalar_one_or_none()
    if name is None:
        raise HTTPException(404, "You are not in this group.")
    return name


@router.get("")
async def mine(uid: str = Depends(member), c: AsyncConnection = Depends(connection, scope="function")) -> list[dict[str, Any]]:
    rows = await c.execute(text(
        "select g.id, g.name, g.code, (select count(*) from group_members x where x.group_id = g.id) as members "
        "from study_groups g join group_members m on m.group_id = g.id where m.user_id = :u order by g.created_at desc"), {"u": uid})
    return [dict(r) for r in rows.mappings()]


@router.post("", status_code=201)
async def create(body: NewGroup, uid: str = Depends(member), c: AsyncConnection = Depends(connection, scope="function")) -> dict[str, Any]:
    await ensure_user(c, uid)
    if (await c.execute(text("select count(*) from group_members where user_id = :u"), {"u": uid})).scalar_one() >= 30:
        raise HTTPException(409, "You are in 30 groups already. Leave one first.")
    code = "".join(secrets.choice(ALPHABET) for _ in range(8))
    gid = (await c.execute(text("insert into study_groups (name, code) values (:n, :c) returning id"), {"n": body.name, "c": code})).scalar_one()
    await c.execute(text("insert into group_members (group_id, user_id, name) values (:g, :u, :n)"), {"g": gid, "u": uid, "n": body.member})
    return {"id": gid, "name": body.name, "code": code, "members": 1}


@router.post("/join")
async def join(body: JoinGroup, request: Request, uid: str = Depends(member), c: AsyncConnection = Depends(connection, scope="function")) -> dict[str, Any]:
    request.app.state.limits.check(f"join:{uid}", 10, 600, "Too many tries. Wait a few minutes.")
    await ensure_user(c, uid)
    code = re.sub(r"[^A-Z0-9]", "", body.code.upper())
    g = (await c.execute(text("select id, name, code from study_groups where code = :c for update"), {"c": code})).mappings().one_or_none()
    if g is None:
        raise HTTPException(404, "No group has that code.")
    count = (await c.execute(text("select count(*) from group_members where group_id = :g and user_id <> :u"), {"g": g["id"], "u": uid})).scalar_one()
    if count >= MAX_MEMBERS:
        raise HTTPException(409, "This group is full.")
    await c.execute(text("insert into group_members (group_id, user_id, name) values (:g, :u, :n) "
                         "on conflict (group_id, user_id) do update set name = excluded.name"), {"g": g["id"], "u": uid, "n": body.member})
    return {**g, "members": count + 1}


@router.delete("/{gid}/me", status_code=204)
async def leave(gid: uuid.UUID, uid: str = Depends(member), c: AsyncConnection = Depends(connection, scope="function")) -> None:
    await c.execute(text("delete from group_members where group_id = :g and user_id = :u"), {"g": gid, "u": uid})
    await c.execute(text("delete from study_groups g where id = :g and not exists (select 1 from group_members m where m.group_id = g.id)"), {"g": gid})


@router.put("/{gid}/score", status_code=204)
async def score(gid: uuid.UUID, body: Score, uid: str = Depends(member), c: AsyncConnection = Depends(connection, scope="function")) -> None:
    await c.execute(text("update group_members set xp = :x, xp_week = :w, name = :n where group_id = :g and user_id = :u"),
                    {"x": body.xp, "w": body.week, "n": body.member, "g": gid, "u": uid})


@router.get("/{gid}")
async def feed(gid: uuid.UUID, week: Week, after: int = 0, uid: str = Depends(member), c: AsyncConnection = Depends(connection, scope="function")) -> dict[str, Any]:
    await _member_name(c, gid, uid)
    # The newest 100 when opening, then only what is new.
    msgs = (await c.execute(text(
        "select * from (select id, name, from_ai, body, attachment, created_at, user_id = :u as mine from group_messages "
        "where group_id = :g and id > :a order by id desc limit 100) t order by id"), {"g": gid, "a": after, "u": uid})).mappings().all()
    board = (await c.execute(text(
        "select name, case when xp_week = :w then xp else 0 end as xp, user_id = :u as me from group_members "
        "where group_id = :g order by 2 desc, joined_at"), {"g": gid, "w": week, "u": uid})).mappings().all()
    return {"messages": [dict(m) for m in msgs], "board": [dict(b) for b in board]}


@router.post("/{gid}/messages", status_code=201)
async def post(gid: uuid.UUID, body: NewMessage, request: Request, jobs: BackgroundTasks, who: Caller = Depends(caller),
               uid: str = Depends(member), c: AsyncConnection = Depends(connection, scope="function"), s: Settings = Depends(get_settings)) -> dict[str, Any]:
    limits = request.app.state.limits
    limits.check(f"post:{uid}", 30, 60, "Too many messages at once. Wait a minute.")
    name = await _member_name(c, gid, uid)
    attachment = to_json(body.attachment) if body.attachment else None
    if attachment and len(attachment) > 200_000:
        raise HTTPException(413, "That is too large to share.")
    if body.ask:
        if request.app.state.openai is None:
            raise HTTPException(503, "The AI professor is not connected on this server.")
        await spend(request, who, s)
    mid = (await c.execute(text("insert into group_messages (group_id, user_id, name, body, attachment) "
                                "values (:g, :u, :n, :b, cast(:a as jsonb)) returning id"),
                           {"g": gid, "u": uid, "n": name, "b": body.body.replace("\x00", ""), "a": attachment})).scalar_one()
    if body.ask:
        jobs.add_task(_answer, request.app, gid, mid, body.language, s)
    return {"id": mid}


async def _answer(app: Any, gid: uuid.UUID, mid: int, language: str, s: Settings) -> None:
    """Runs after the response is sent, so it opens its own transactions."""
    async with app.state.engine.connect() as c:
        rows = (await c.execute(text("select name, body, from_ai from group_messages where group_id = :g and id <= :m order by id desc limit 12"),
                                {"g": gid, "m": mid})).all()
    messages = [ai.Message(role="assistant" if r.from_ai else "user", content=r.body if r.from_ai else f"{r.name}: {r.body}") for r in reversed(rows)]
    try:
        reply = await ai.complete(app.state.openai, ai.AIRequest(task="group", messages=messages, language=language), s)
    except openai.APIError as e:
        reply = ai.friendly(e)
    async with app.state.engine.begin() as c:
        await c.execute(text("insert into group_messages (group_id, name, from_ai, body) select :g, 'Professor', true, :b "
                             "where exists (select 1 from study_groups where id = :g)"), {"g": gid, "b": reply.replace("\x00", "") or "…"})
