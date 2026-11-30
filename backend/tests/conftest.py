import os
import sys
import tempfile
from pathlib import Path

# Must run before anything imports app.core.config: settings are read once at
# import, and tests must never touch the developer's real database.
_TEST_DB = Path(tempfile.mkdtemp(prefix="rocketglobe-tests-")) / "test.db"
os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DB.as_posix()}"
# Helper modules (fake_ll2, factories) import as top-level names.
sys.path.insert(0, str(Path(__file__).parent))

import pytest  # noqa: E402
from fake_ll2 import FakeLL2  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app.core.config import settings  # noqa: E402
from app.db.session import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Base  # noqa: E402

Base.metadata.create_all(bind=engine)


@pytest.fixture
def db():
    """A private in-memory database per test."""
    memory = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=memory)
    session = sessionmaker(bind=memory)()
    try:
        yield session
    finally:
        session.close()
        memory.dispose()


@pytest.fixture
def app_db():
    """The file database the FastAPI app itself uses, emptied before each test."""
    with engine.begin() as connection:
        for table in reversed(Base.metadata.sorted_tables):
            connection.execute(table.delete())
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def api(app_db):
    return TestClient(app)


@pytest.fixture
def ll2(monkeypatch):
    """A fake LL2 server, with request spacing and backoff zeroed so tests run instantly."""
    fake = FakeLL2()
    monkeypatch.setattr(settings, "LL2_MIN_REQUEST_INTERVAL", 0.0)
    monkeypatch.setattr(settings, "LL2_LAUNCHES_MIN_REQUEST_INTERVAL", 0.0)
    monkeypatch.setattr(settings, "LL2_BASE_BACKOFF", 0.0)
    monkeypatch.setattr(settings, "LL2_MAX_BACKOFF", 0.0)
    monkeypatch.setattr("app.services.sync.runner.LL2Client", lambda: fake.client())
    return fake
