"""FastAPI service for AI Professor."""
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

import openai
from fastapi import Depends, FastAPI, HTTPException, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse

from . import ai, groups, pdf, sync
from .config import Settings, get_settings
from .db import make_engine
from .limits import spend
from .security import Caller, RateLimiter, caller


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    s = get_settings()
    key = s.openai_api_key.get_secret_value()
    app.state.openai = openai.AsyncOpenAI(api_key=key, base_url=s.openai_base_url or None, timeout=180, max_retries=1) if key else None
    app.state.engine = make_engine(s)
    app.state.limits = RateLimiter()
    yield
    if app.state.openai:
        await app.state.openai.close()
    if app.state.engine:
        await app.state.engine.dispose()


app = FastAPI(title="AI Professor API", version="1.0.0", lifespan=lifespan)
app.include_router(sync.router)
app.include_router(groups.router)


@app.middleware("http")
async def limit_body(request: Request, call_next):
    if request.method in ("POST", "PUT"):
        size = request.headers.get("content-length", "")
        if not size.isdigit():
            return JSONResponse({"detail": "Content-Length is required."}, 411)
        cap = (get_settings().pdf_max_mb + 1) * 1_000_000 if request.url.path == "/api/pdf" else 13_000_000
        if int(size) > cap:
            return JSONResponse({"detail": "That is too large to send."}, 413)
    return await call_next(request)


# Added last, so it wraps everything above and error answers also carry CORS headers.
app.add_middleware(CORSMiddleware, allow_origins=get_settings().origins, allow_methods=["GET", "POST", "PUT", "DELETE"],
                   allow_headers=["Authorization", "Content-Type"], max_age=3600)


@app.exception_handler(RequestValidationError)
async def invalid(_: Request, e: RequestValidationError) -> JSONResponse:
    """One readable sentence, because the app shows `detail` to the user."""
    first = e.errors()[0]
    where = ".".join(str(p) for p in first["loc"][1:])
    message = first["msg"].removeprefix("Value error, ")
    return JSONResponse({"detail": message if first["type"] == "value_error" or not where else f"{where}: {message}"}, 422)


@app.get("/health")
async def health(request: Request, s: Settings = Depends(get_settings)) -> dict[str, bool]:
    st = request.app.state
    return {"ok": True, "ai": st.openai is not None, "accounts": st.engine is not None and bool(s.clerk_issuer), "ai_needs_sign_in": s.require_auth}


@app.post("/api/ai")
async def ask(body: ai.AIRequest, request: Request, who: Caller = Depends(caller), s: Settings = Depends(get_settings)) -> StreamingResponse:
    client = request.app.state.openai
    if client is None:
        raise HTTPException(503, "The AI professor is not connected on this server.")
    if s.require_auth and not who.user_id:
        raise HTTPException(401, "Sign in to ask the professor.")
    await spend(request, who, s)
    return StreamingResponse(ai.stream(client, body, s), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.post("/api/pdf")
async def read_pdf(file: UploadFile, request: Request, who: Caller = Depends(caller), s: Settings = Depends(get_settings)) -> dict[str, Any]:
    """Text of each page, the outline and the title. The file is not kept."""
    if s.require_auth and not who.user_id:
        raise HTTPException(401, "Sign in to upload a document.")
    request.app.state.limits.check(f"pdf:{who.key}", 20, 600, "Too many uploads at once. Wait a few minutes.")
    data = await file.read(s.pdf_max_mb * 1_000_000 + 1)
    if len(data) > s.pdf_max_mb * 1_000_000:
        raise HTTPException(413, f"PDFs can be up to {s.pdf_max_mb} MB.")
    try:
        return await pdf.extract(data, s.pdf_timeout)
    except pdf.PdfError as e:
        raise HTTPException(422, str(e)) from None
