import pytest
from fastapi.testclient import TestClient
from sqlalchemy.event import listen
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from app import domain, rate_limit
from app.db import enable_foreign_keys, get_session
from app.llm import FakeProvider, get_llm
from app.main import app


@pytest.fixture
def engine():
    """A brand-new, seeded, in-memory database for each test."""
    # "sqlite://" means in-memory. StaticPool makes every session reuse one connection;
    # without it each new connection would open its own, empty, in-memory database.
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    listen(engine, "connect", enable_foreign_keys)  # same foreign-key rule as the real database
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        domain.seed_if_empty(session)
    yield engine
    engine.dispose()


@pytest.fixture
def fake_llm():
    """Stands in for the AI. A test sets .result or .error before posting a request."""
    return FakeProvider()


@pytest.fixture
def client(engine, fake_llm):
    """An HTTP client that uses the test database and the fake AI instead of the real ones."""

    def get_test_session():
        with Session(engine, expire_on_commit=False) as session:
            yield session

    app.dependency_overrides[get_session] = get_test_session
    app.dependency_overrides[get_llm] = lambda: fake_llm  # tests never reach the network
    rate_limit.recent_requests.clear()  # every test starts with a fresh rate limit
    # Deliberately not "with TestClient(app)": that would run the startup hook,
    # which creates and seeds the real SQLite file.
    yield TestClient(app)
    app.dependency_overrides.clear()
