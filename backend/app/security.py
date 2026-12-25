"""Who is asking, and how often they may ask."""
import time
from collections import defaultdict, deque
from dataclasses import dataclass
from functools import lru_cache

import jwt
from fastapi import Depends, HTTPException, Request
from starlette.concurrency import run_in_threadpool

from .config import Settings, get_settings


@dataclass(frozen=True)
class Caller:
    key: str
    user_id: str | None


@lru_cache
def _jwks(issuer: str) -> jwt.PyJWKClient:
    return jwt.PyJWKClient(f"{issuer}/.well-known/jwks.json", cache_keys=True, timeout=5)


def verify(token: str, s: Settings) -> str:
    """Check a Clerk session token and return the user id."""
    issuer = s.clerk_issuer.rstrip("/")
    key = _jwks(issuer).get_signing_key_from_jwt(token)
    claims = jwt.decode(token, key.key, algorithms=["RS256"], issuer=issuer, leeway=5,
                        options={"require": ["exp", "iss", "sub"], "verify_aud": False})
    # Clerk names the site a token was made for; refuse tokens minted for another site.
    if claims.get("azp") and claims["azp"].rstrip("/") not in s.origins:
        raise jwt.InvalidTokenError("token is for another site")
    return claims["sub"]


async def caller(request: Request, s: Settings = Depends(get_settings)) -> Caller:
    """The signed-in user, or a guest known by network address."""
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    if s.clerk_issuer and scheme.lower() == "bearer" and token:
        try:
            uid = await run_in_threadpool(verify, token, s)
        except jwt.PyJWKClientConnectionError:
            raise HTTPException(503, "Sign-in could not be checked. Try again.") from None
        except jwt.PyJWTError:
            raise HTTPException(401, "Your sign-in has expired. Sign in again.") from None
        return Caller(f"user:{uid}", uid)
    return Caller("ip:" + (request.client.host if request.client else "unknown"), None)


async def member(who: Caller = Depends(caller)) -> str:
    if not who.user_id:
        raise HTTPException(401, "Sign in to use this.")
    return who.user_id


class RateLimiter:
    """Sliding window kept in memory. With several server processes, each one counts separately."""

    def __init__(self) -> None:
        self.hits: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str, limit: int, window: float, message: str) -> None:
        now = time.monotonic()
        if len(self.hits) > 10_000:
            self.hits = defaultdict(deque, {k: q for k, q in self.hits.items() if q and now - q[-1] < 86_400})
        q = self.hits[key]
        while q and now - q[0] >= window:
            q.popleft()
        if len(q) >= limit:
            raise HTTPException(429, message, headers={"Retry-After": str(int(window - (now - q[0])) + 1)})
        q.append(now)
