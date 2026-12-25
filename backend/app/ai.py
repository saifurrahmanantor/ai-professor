"""The professor: builds each prompt from prompts.json and streams the answer from OpenAI's Responses API."""
import json
import logging
import re
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any, Literal

import openai
from pydantic import BaseModel, Field, field_validator, model_validator

from .config import Settings

log = logging.getLogger("ai")
PROMPTS: dict[str, Any] = json.loads(Path(__file__).with_name("prompts.json").read_text("utf-8"))

DEFAULT_TOKENS = 4000
# Reasoning models spend output tokens on thinking first, so leave room for that.
THINKING_TOKENS = 8000
MAX_IMAGE = 2_800_000  # about 2 MB of JPEG as base64
_IMAGE = re.compile(r"^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$")


class Message(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=40_000)


class AIRequest(BaseModel):
    task: str
    messages: list[Message] = Field(min_length=1, max_length=40)
    language: str = Field(default="English", pattern=r"^[A-Za-z ]{2,30}$")
    level: str = "undergraduate"
    student: str = Field(default="", max_length=8_000)
    material: str = Field(default="", max_length=160_000)
    work: str = Field(default="", max_length=30_000)
    images: list[str] = Field(default=[], max_length=4)

    @field_validator("task")
    @classmethod
    def known_task(cls, v: str) -> str:
        if v not in PROMPTS["tasks"]:
            raise ValueError("Unknown task")
        return v

    @field_validator("level")
    @classmethod
    def known_level(cls, v: str) -> str:
        if v not in PROMPTS["levels"]:
            raise ValueError("Unknown level")
        return v

    @field_validator("images")
    @classmethod
    def safe_images(cls, v: list[str]) -> list[str]:
        for i in v:
            if len(i) > MAX_IMAGE:
                raise ValueError("That picture is too large")
            if not _IMAGE.match(i):
                raise ValueError("Pictures must be JPEG, PNG or WebP")
        return v

    @model_validator(mode="after")
    def limits(self) -> "AIRequest":
        if self.messages[-1].role != "user":
            raise ValueError("The last message must be from the student")
        if sum(len(m.content) for m in self.messages) > 120_000:
            raise ValueError("This conversation is too long. Start a new one.")
        return self


def instructions(req: AIRequest) -> str:
    """The system prompt. scripts/preview/platform.ts builds the same text; tests compare the two."""
    task = PROMPTS["tasks"][req.task]
    parts = [PROMPTS["persona"], "Your task now: " + task["system"]]
    if task.get("figures"):
        parts.append(PROMPTS["viz"])
    parts.append(PROMPTS["levels"][req.level])
    parts.append(PROMPTS["language"].replace("{language}", req.language))
    if req.language in PROMPTS["languages"]:
        parts.append(PROMPTS["languages"][req.language])
    if task.get("json"):
        parts.append(PROMPTS["json"] + "\nShape: " + task["shape"])
    if req.student:
        parts.append(f"<student>\n{req.student}\n</student>")
    return "\n\n".join(parts)


def last_message(req: AIRequest) -> str:
    out = ""
    if req.material:
        out += f"<material>\n{req.material}\n</material>\n\n"
    if req.work:
        out += f"<work>\n{req.work}\n</work>\n\n"
    out += req.messages[-1].content
    return out + "\n\nReply as JSON." if PROMPTS["tasks"][req.task].get("json") else out


def openai_args(req: AIRequest, s: Settings) -> dict[str, Any]:
    task = PROMPTS["tasks"][req.task]
    content: list[dict[str, Any]] = [{"type": "input_text", "text": last_message(req)}]
    content += [{"type": "input_image", "image_url": i, "detail": "high"} for i in req.images]
    args: dict[str, Any] = {
        "model": s.openai_model, "instructions": instructions(req), "store": False,
        "input": [m.model_dump() for m in req.messages[:-1]] + [{"role": "user", "content": content}],
        "max_output_tokens": task.get("max", DEFAULT_TOKENS) + THINKING_TOKENS,
    }
    if task.get("json"):
        args["text"] = {"format": {"type": "json_object"}}
    return args


def _event(**data: str) -> str:
    return f"data: {json.dumps(data)}\n\n"


def friendly(e: Exception) -> str:
    if isinstance(e, openai.RateLimitError):
        log.warning("OpenAI rate or spending limit reached")
        return "The AI service is at its limit right now. Try again later."
    if isinstance(e, (openai.AuthenticationError, openai.PermissionDeniedError, openai.NotFoundError)):
        log.error("OpenAI rejected the key or the model: %s", type(e).__name__)
        return "The AI service is not set up correctly. Tell the site owner."
    log.error("OpenAI call failed: %s", type(e).__name__)
    return "The professor could not answer. Try again."


async def stream(client: openai.AsyncOpenAI, req: AIRequest, s: Settings) -> AsyncIterator[str]:
    """Server-sent events: {"delta": text} pieces, then {"done": reason}, or one {"error": message}."""
    try:
        async with await client.responses.create(**openai_args(req, s), stream=True) as events:
            async for e in events:
                if e.type in ("response.output_text.delta", "response.refusal.delta"):
                    yield _event(delta=e.delta)
                elif e.type == "response.completed":
                    yield _event(done="complete")
                elif e.type == "response.incomplete":
                    yield _event(done="cut")
                elif e.type in ("response.failed", "error"):
                    log.error("stream failed")
                    yield _event(error="The professor could not finish. Try again.")
    except openai.APIError as e:
        yield _event(error=friendly(e))


async def complete(client: openai.AsyncOpenAI, req: AIRequest, s: Settings) -> str:
    return (await client.responses.create(**openai_args(req, s))).output_text
