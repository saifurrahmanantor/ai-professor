"""Database connection. SQL is written out, because the queries are few and rely on PostgreSQL features."""
import json
import re
from collections.abc import AsyncIterator
from typing import Any

from fastapi import HTTPException, Request
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine, create_async_engine

from .config import Settings


def make_engine(s: Settings) -> AsyncEngine | None:
    url = s.database_url.get_secret_value()
    if not url:
        return None
    url = re.sub(r"^postgres(ql)?(\+\w+)?://", "postgresql+asyncpg://", url)
    # Supabase's transaction pooler cannot keep prepared statements between queries.
    return create_async_engine(url, pool_size=5, max_overflow=5, pool_pre_ping=True, pool_recycle=300,
                               connect_args={"statement_cache_size": 0, "prepared_statement_cache_size": 0,
                                             "prepared_statement_name_func": lambda: ""})


async def connection(request: Request) -> AsyncIterator[AsyncConnection]:
    """One transaction per request. Used with scope="function", so it commits before the answer is sent."""
    engine: AsyncEngine | None = request.app.state.engine
    if engine is None:
        raise HTTPException(503, "Accounts are not set up on this server.")
    async with engine.begin() as c:
        yield c


async def ensure_user(c: AsyncConnection, uid: str) -> None:
    await c.execute(text("insert into users (id) values (:u) on conflict do nothing"), {"u": uid})



def to_json(value: Any) -> str:
    """JSON that PostgreSQL accepts: emoji stay, NUL and broken halves of characters go."""
    raw = json.dumps(value, ensure_ascii=False)
    return raw.replace("\\u0000", "").encode("utf-8", "ignore").decode("utf-8")
