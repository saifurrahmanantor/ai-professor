"""Keep one student's data the same on all their devices. The newest write of each item wins."""
import time
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from .db import connection, ensure_user, to_json
from .security import member

router = APIRouter(prefix="/api")

Kind = Literal["profile", "conversation", "note", "deck", "quiz", "topic", "day", "event", "goal", "mindmap", "doc", "homework", "review"]
ItemId = Annotated[str, Field(pattern=r"^[A-Za-z0-9_.-]{1,120}$")]
MAX_ITEM = 1_500_000
MAX_ITEMS_PER_USER = 20_000
PAGE = 300


class Change(BaseModel):
    kind: Kind
    id: ItemId
    data: dict[str, Any]
    updated_at: int = Field(ge=0)
    deleted: bool = False


class SyncRequest(BaseModel):
    cursor: int = Field(default=0, ge=0)
    changes: list[Change] = Field(default=[], max_length=PAGE)


@router.post("/sync")
async def sync(body: SyncRequest, uid: str = Depends(member), c: AsyncConnection = Depends(connection, scope="function")) -> dict[str, Any]:
    await ensure_user(c, uid)
    # Updating the user row locks it, so revisions of one user are always visible in order.
    rev = (await c.execute(text("update users set rev = rev + 1 where id = :u returning rev"), {"u": uid})).scalar_one()
    if body.changes:
        # A device with a clock far ahead must not win for ever.
        newest = int(time.time() * 1000) + 60_000
        # Fixed order, one row per key: the last change in the request stands.
        rows = {(x.kind, x.id): x for x in body.changes}
        params = []
        for x in rows.values():
            raw = "{}" if x.deleted else to_json(x.data)
            if len(raw) > MAX_ITEM:
                raise HTTPException(413, f"One item is too large to save ({x.kind}).")
            params.append({"u": uid, "k": x.kind, "i": x.id, "d": raw, "t": min(x.updated_at, newest), "x": x.deleted, "r": rev})
        await c.execute(text(
            "insert into items (user_id, kind, id, data, updated_at, deleted, rev) "
            "values (:u, :k, :i, cast(:d as jsonb), :t, :x, :r) "
            "on conflict (user_id, kind, id) do update set data = excluded.data, updated_at = excluded.updated_at, "
            "deleted = excluded.deleted, rev = excluded.rev where items.updated_at <= excluded.updated_at"), params)
        gone = [x.id for x in rows.values() if x.kind == "doc" and x.deleted]
        if gone:
            await c.execute(text("delete from documents where user_id = :u and id = any(:ids)"), {"u": uid, "ids": gone})
        if (await c.execute(text("select count(*) from items where user_id = :u"), {"u": uid})).scalar_one() > MAX_ITEMS_PER_USER:
            raise HTTPException(413, "Your account is full. Delete some old conversations or notes.")
    # Revisions are shared by all rows of one push, so a page must end on a whole revision.
    got = (await c.execute(text(
        "select kind, id, data, updated_at, deleted, rev from items where user_id = :u and rev > :c and rev <= coalesce("
        " (select rev from items where user_id = :u and rev > :c order by rev offset :n limit 1), :r) order by rev"),
        {"u": uid, "c": body.cursor, "n": PAGE - 1, "r": rev})).mappings().all()
    more = len(got) >= PAGE
    return {"changes": [{k: r[k] for k in ("kind", "id", "data", "updated_at", "deleted")} for r in got],
            "cursor": got[-1]["rev"] if more else rev, "more": more}


class DocumentBody(BaseModel):
    pages: list[Annotated[str, Field(max_length=20_000)]] = Field(max_length=1500)


@router.put("/documents/{doc_id}", status_code=204)
async def save_document(doc_id: ItemId, body: DocumentBody, uid: str = Depends(member), c: AsyncConnection = Depends(connection, scope="function")) -> None:
    await ensure_user(c, uid)
    await c.execute(text("select 1 from users where id = :u for update"), {"u": uid})
    count = (await c.execute(text("select count(*) from documents where user_id = :u and id <> :i"), {"u": uid, "i": doc_id})).scalar_one()
    if count >= 200:
        raise HTTPException(413, "You have 200 documents already. Delete some first.")
    await c.execute(text("insert into documents (user_id, id, body) values (:u, :i, cast(:b as jsonb)) "
                         "on conflict (user_id, id) do update set body = excluded.body"),
                    {"u": uid, "i": doc_id, "b": to_json(body.pages)})


@router.get("/documents/{doc_id}")
async def load_document(doc_id: ItemId, uid: str = Depends(member), c: AsyncConnection = Depends(connection, scope="function")) -> dict[str, Any]:
    row = (await c.execute(text("select body from documents where user_id = :u and id = :i"), {"u": uid, "i": doc_id})).scalar_one_or_none()
    if row is None:
        raise HTTPException(404, "This document's text is not in your account.")
    return {"pages": row}


@router.delete("/account", status_code=204)
async def delete_account_data(uid: str = Depends(member), c: AsyncConnection = Depends(connection, scope="function")) -> None:
    """Remove everything stored about the caller. Their group messages stay, without the link to them."""
    await c.execute(text("update group_messages set name = 'Former member' where user_id = :u"), {"u": uid})
    await c.execute(text("delete from ai_usage where who = :w"), {"w": f"user:{uid}"})
    await c.execute(text("delete from users where id = :u"), {"u": uid})
    await c.execute(text("delete from study_groups g where not exists (select 1 from group_members m where m.group_id = g.id)"))
