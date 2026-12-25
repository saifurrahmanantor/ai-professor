"""A stand-in for OpenAI and Clerk, for tests only. Speaks the real wire formats, so the real SDKs are exercised.

Run it alone with: python -m tests.stub 9100
"""
import base64
import json
import sys
import time
from typing import Any

import jwt
import uvicorn
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, StreamingResponse

from app.ai import PROMPTS

app = FastAPI()
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
seen: list[dict[str, Any]] = []


def token(sub: str, issuer: str, azp: str = "http://localhost:3000", ttl: int = 3600) -> str:
    now = int(time.time())
    return jwt.encode({"sub": sub, "iss": issuer, "azp": azp, "iat": now, "nbf": now, "exp": now + ttl}, KEY, "RS256", {"kid": "test"})


@app.get("/.well-known/jwks.json")
def jwks() -> dict[str, Any]:
    n = KEY.public_key().public_numbers()
    enc = lambda i: base64.urlsafe_b64encode(i.to_bytes((i.bit_length() + 7) // 8, "big")).rstrip(b"=").decode()  # noqa: E731
    return {"keys": [{"kty": "RSA", "kid": "test", "use": "sig", "alg": "RS256", "n": enc(n.n), "e": enc(n.e)}]}


@app.get("/token/{sub}")
def give_token(sub: str, request: Request) -> str:
    return token(sub, str(request.base_url).rstrip("/"))


Q = [
    {"type": "mcq", "topic": "Chain rule", "q": "What is the derivative of $\\sin(3x)$?", "options": ["$\\cos(3x)$", "$3\\cos(3x)$", "$-3\\cos(3x)$", "$3\\sin(3x)$"], "answer": 1, "explain": "Multiply by the inner derivative $3$."},
    {"type": "truefalse", "topic": "Continuity", "q": "Every continuous function is differentiable.", "answer": False, "explain": "$|x|$ is continuous but has a corner at $0$."},
    {"type": "numerical", "topic": "Definite integral", "q": "Compute $\\int_0^1 x^2\\,dx$ to three decimals.", "answer": 0.3333, "tolerance": 0.01, "unit": "", "explain": "An antiderivative is $x^3/3$."},
    {"type": "short", "topic": "Limits", "q": "Say in words what a limit is.", "answer": "The value that $f(x)$ approaches.", "rubric": ["approaches", "not about the value at the point"], "explain": "The value at the point itself does not matter."},
]
ANSWERS: dict[str, Any] = {
    "remember": {"notes": ["Studies applied mathematics", "Finds the chain rule hard"], "topics": [{"name": "Chain rule", "subject": "Calculus", "score": 0.4}], "title": "Derivatives and slope"},
    "search_terms": {"terms": ["derivative", "slope"]},
    "doc_formulas": {"formulas": [{"name": "Definition", "tex": "f'(x)=\\lim_{h\\to 0}\\frac{f(x+h)-f(x)}{h}", "meaning": "The slope as a limit", "page": 2}]},
    "quiz": {"title": "Calculus check", "questions": Q},
    "grade": {"grades": [{"id": 3, "score": 0.7, "feedback": "Good idea. Say also that the value at the point does not matter."}]},
    "homework": {"unclear": "", "problem": "Find $\\int x e^x dx$.", "topic": "Integration by parts", "hints": ["Which product rule can you reverse?", "Let $u = x$.", "Then $dv = e^x dx$."],
                 "steps": [{"title": "Choose the parts", "work": "$$u = x,\\quad dv = e^x dx$$", "why": "$x$ becomes simpler when differentiated."}, {"title": "Apply the formula", "work": "$$x e^x - \\int e^x dx$$", "why": "This is integration by parts."}],
                 "answer": "$(x-1)e^x + C$", "check": "Differentiate the answer."},
    "similar": {"problems": [{"q": "Find $\\int x\\cos x\\,dx$.", "hint": "Parts again.", "answer": "$x\\sin x + \\cos x + C$"}]},
    "flashcards": {"title": "Derivatives", "cards": [{"front": "What does $f'(a)$ measure?", "back": "The slope of the tangent at $a$."}, {"front": "When does $f'$ fail to exist?", "back": "At corners, jumps and vertical tangents."}]},
    "mindmap": {"label": "Derivative", "children": [{"label": "Meaning", "children": [{"label": "Slope"}, {"label": "Rate of change"}]}, {"label": "Rules", "children": [{"label": "Product rule"}, {"label": "Chain rule"}]}, {"label": "Uses", "children": [{"label": "Optimization"}]}]},
    "syllabus": {"title": "Calculus exam", "topics": [{"name": "Limits", "minutes": 60, "activity": "Work ten limits"}, {"name": "Chain rule", "minutes": 90, "activity": "Practice compositions"}]},
    "citation": {"type": "article", "title": "On Slopes", "authors": ["Rahman, A.", "Lee, B."], "year": "2020", "venue": "Journal of Tests", "volume": "3", "number": "", "pages": "1-9", "publisher": "", "doi": "", "arxiv": ""},
    "voice": "The derivative tells you how fast something changes. Think of the speedometer in a car. What would a derivative of zero mean?",
}
CHAT = """The **derivative** measures how fast $f$ changes. Think of a speedometer.

$$f'(x) = \\lim_{h \\to 0} \\frac{f(x+h) - f(x)}{h}$$

Move the point and watch the tangent:

```viz
{"tool":"calculus","f":"x^3-3*x","a":0,"b":2}
```

What does $f'(x) = 0$ say about the graph? [p. 2]"""


def reply_for(instructions: str) -> str:
    for name, t in PROMPTS["tasks"].items():
        if t["system"] in instructions:
            a = ANSWERS.get(name, CHAT)
            return a if isinstance(a, str) else json.dumps(a)
    return "?"


@app.post("/v1/responses")
async def responses(request: Request) -> Any:
    body = await request.json()
    seen.append(body)
    if request.headers.get("authorization") == "Bearer bad":
        return JSONResponse({"error": {"message": "bad key", "type": "invalid_request_error"}}, 401)
    out = reply_for(body["instructions"])
    base = {"id": "r1", "object": "response", "created_at": 0, "model": body["model"], "parallel_tool_calls": False, "tool_choice": "auto", "tools": []}
    message = {"id": "m1", "type": "message", "role": "assistant", "status": "completed", "content": [{"type": "output_text", "text": out, "annotations": []}]}
    if not body.get("stream"):
        return {**base, "status": "completed", "output": [message]}

    def events():
        n = 0
        for i in range(0, len(out), 40):
            n += 1
            yield {"type": "response.output_text.delta", "item_id": "m1", "output_index": 0, "content_index": 0, "sequence_number": n, "logprobs": [], "delta": out[i:i + 40]}
            time.sleep(0.004)
        yield {"type": "response.completed", "sequence_number": n + 1, "response": {**base, "status": "completed", "output": [message]}}

    return StreamingResponse((f"event: {e['type']}\ndata: {json.dumps(e)}\n\n" for e in events()), media_type="text/event-stream")


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=int(sys.argv[1]), log_level="warning")
