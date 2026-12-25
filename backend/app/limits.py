"""Count AI answers, so that one person or one bad day cannot spend the whole budget."""
from datetime import UTC, datetime

from fastapi import HTTPException, Request
from sqlalchemy import text

from .config import Settings
from .security import Caller


async def spend(request: Request, who: Caller, s: Settings) -> None:
    limits, engine = request.app.state.limits, request.app.state.engine
    limits.check(f"ai:{who.key}", s.ai_per_minute, 60, "Too many questions at once. Wait a minute and try again.")
    mine, total = "You have reached today's limit of AI answers.", "The professor has reached the limit for today."
    if engine is None:
        limits.check(f"day:{who.key}", s.ai_per_day, 86_400, mine)
        limits.check("day:*", s.ai_per_day_total, 86_400, total)
        return
    # Stored in the database, so a restart or a second server does not reset the count.
    async with engine.begin() as c:
        for key, cap, message in ((who.key, s.ai_per_day, mine), ("*", s.ai_per_day_total, total)):
            n = (await c.execute(text(
                "insert into ai_usage (day, who, calls) values (:d, :w, 1) on conflict (day, who) do update set calls = ai_usage.calls + 1 returning calls"),
                {"d": datetime.now(UTC).date(), "w": key})).scalar_one()
            if n > cap:
                raise HTTPException(429, message)
