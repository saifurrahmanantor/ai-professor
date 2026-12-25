import os
import subprocess
import threading
import time
from pathlib import Path

import pytest
import uvicorn

from . import stub

STUB = "http://127.0.0.1:9155"
DB = os.environ.get("TEST_DATABASE_URL", "")
os.environ.update(OPENAI_API_KEY="test", OPENAI_BASE_URL=f"{STUB}/v1", CLERK_ISSUER=STUB, DATABASE_URL=DB, AI_PER_MINUTE="1000")


@pytest.fixture(scope="session", autouse=True)
def stub_server():
    server = uvicorn.Server(uvicorn.Config(stub.app, port=9155, log_level="error"))
    threading.Thread(target=server.run, daemon=True).start()
    while not server.started:
        time.sleep(0.01)
    yield
    server.should_exit = True


@pytest.fixture(scope="session")
def database():
    if not DB:
        pytest.skip("set TEST_DATABASE_URL to an empty scratch database")
    sql = Path(__file__).parents[2] / "supabase/migrations/0001_init.sql"
    subprocess.run(["psql", DB, "-qv", "ON_ERROR_STOP=1", "-c", "drop schema public cascade; create schema public", "-f", str(sql)], check=True, capture_output=True)


@pytest.fixture
def api():
    from fastapi.testclient import TestClient

    from app.main import app
    with TestClient(app) as c:
        yield c


@pytest.fixture
def auth():
    return lambda who="ana", **k: {"Authorization": "Bearer " + stub.token(who, STUB, **k)}
