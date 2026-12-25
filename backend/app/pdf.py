"""Read a PDF with PyMuPDF in a separate process, so a broken or hostile file cannot harm the server."""
import asyncio
import json
import sys
import tempfile
from pathlib import Path
from typing import Any

MAX_PAGES = 1500
MAX_PAGE_CHARS = 20_000


class PdfError(Exception):
    pass


async def extract(data: bytes, timeout: float) -> dict[str, Any]:
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "in.pdf"
        path.write_bytes(data)
        proc = await asyncio.create_subprocess_exec(
            sys.executable, "-m", "app.pdf", str(path),
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL)
        try:
            out, _ = await asyncio.wait_for(proc.communicate(), timeout)
        except TimeoutError:
            raise PdfError("This PDF took too long to read. Try a shorter part of it.") from None
        finally:
            if proc.returncode is None:
                proc.kill()
                await proc.wait()
    if proc.returncode != 0:
        raise PdfError("This file could not be read as a PDF.")
    result = json.loads(out)
    if "error" in result:
        raise PdfError(result["error"])
    return result


def _main(path: str) -> dict[str, Any]:
    import resource

    import pymupdf

    resource.setrlimit(resource.RLIMIT_AS, (2 << 30, 2 << 30))
    doc = pymupdf.open(path, filetype="pdf")
    if doc.needs_pass:
        return {"error": "This PDF is locked with a password. Remove the password first."}
    if doc.page_count > MAX_PAGES:
        return {"error": f"This PDF has {doc.page_count} pages. The limit is {MAX_PAGES}."}
    pages = [page.get_text("text", sort=True).replace("\x00", "").strip()[:MAX_PAGE_CHARS] for page in doc]
    outline = [{"level": lvl, "title": title.strip()[:200], "page": page}
               for lvl, title, page in doc.get_toc(simple=True) if lvl <= 3 and page > 0]
    title = (doc.metadata or {}).get("title") or ""
    return {"title": title.strip()[:300], "pages": pages, "outline": outline[:400]}


if __name__ == "__main__":
    sys.stdout.write(json.dumps(_main(sys.argv[1])))
