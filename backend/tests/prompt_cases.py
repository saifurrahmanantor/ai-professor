"""Requests with the exact prompt they must give. The preview's TypeScript copy is tested against the same file.

After changing a prompt on purpose, renew the file with: python -m tests.prompt_cases
"""
import json
from pathlib import Path
from typing import Any

from app.ai import PROMPTS, AIRequest, instructions, last_message

FILE = Path(__file__).with_name("prompt_cases.json")


def cases() -> list[dict[str, Any]]:
    out = []
    levels, languages = list(PROMPTS["levels"]), ["English", *PROMPTS["languages"], "French"]
    for i, task in enumerate(PROMPTS["tasks"]):
        req = AIRequest(task=task, messages=[{"role": "user", "content": "First"}, {"role": "assistant", "content": "Reply"}, {"role": "user", "content": "Why $x^2$?"}], language=languages[i % len(languages)], level=levels[i % len(levels)],
                        student="Studies maths" if i % 2 else "", material="[p. 1] Text" if i % 3 else "", work="x = 2" if i % 4 == 1 else "")
        out.append({"request": req.model_dump(), "instructions": instructions(req), "last": last_message(req)})
    return out


if __name__ == "__main__":
    FILE.write_text(json.dumps(cases(), ensure_ascii=False, indent=1) + "\n", "utf-8")
