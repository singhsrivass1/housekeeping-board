"""Database engine and the per-request session dependency."""

import os
from pathlib import Path
from typing import Annotated

from dotenv import load_dotenv
from fastapi import Depends
from sqlalchemy.event import listen
from sqlmodel import Session, SQLModel, create_engine

from app import models  # noqa: F401  (importing registers the tables on SQLModel.metadata)

BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env")  # for local development; real environment variables win

# Postgres when DATABASE_URL is set (e.g. Neon's "postgresql://..."), otherwise a local SQLite file.
DATABASE_URL = os.environ.get("DATABASE_URL") or f"sqlite:///{BACKEND_DIR / 'housekeeping.db'}"
IS_SQLITE = DATABASE_URL.startswith("sqlite")

engine = create_engine(
    DATABASE_URL,
    # SQLite only: FastAPI may use a session on a different thread than the one that opened it.
    connect_args={"check_same_thread": False} if IS_SQLITE else {},
    pool_pre_ping=True,  # test a pooled connection before using it (Neon closes idle ones)
)


def enable_foreign_keys(dbapi_connection, connection_record) -> None:
    """SQLite ignores foreign keys unless this is switched on, separately for each connection."""
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


# Postgres always enforces foreign keys; SQLite needs the PRAGMA on every new connection.
if IS_SQLITE:
    listen(engine, "connect", enable_foreign_keys)


def create_tables() -> None:
    SQLModel.metadata.create_all(engine)


def get_session():
    # expire_on_commit=False keeps objects readable after commit, so a route can
    # return them without SQLAlchemy reloading every attribute from the database.
    with Session(engine, expire_on_commit=False) as session:
        yield session


SessionDep = Annotated[Session, Depends(get_session)]
