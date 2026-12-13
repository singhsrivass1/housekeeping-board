"""Database engine and the per-request session dependency."""

from pathlib import Path
from typing import Annotated

from fastapi import Depends
from sqlalchemy.event import listen
from sqlmodel import Session, SQLModel, create_engine

from app import models  # noqa: F401  (importing registers the tables on SQLModel.metadata)

# The SQLite file lives in backend/, no matter which folder you start the server from.
DATABASE_FILE = Path(__file__).resolve().parent.parent / "housekeeping.db"

# check_same_thread=False: FastAPI may use a session on a different thread than
# the one that opened the connection. Each request still gets its own session.
engine = create_engine(f"sqlite:///{DATABASE_FILE}", connect_args={"check_same_thread": False})


def enable_foreign_keys(dbapi_connection, connection_record) -> None:
    """SQLite ignores foreign keys unless this is switched on, separately for each connection."""
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


# Call enable_foreign_keys every time the engine opens a new database connection.
listen(engine, "connect", enable_foreign_keys)


def create_tables() -> None:
    SQLModel.metadata.create_all(engine)


def get_session():
    # expire_on_commit=False keeps objects readable after commit, so a route can
    # return them without SQLAlchemy reloading every attribute from the database.
    with Session(engine, expire_on_commit=False) as session:
        yield session


SessionDep = Annotated[Session, Depends(get_session)]
