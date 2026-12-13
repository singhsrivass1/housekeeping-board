"""Database tables.

Datetimes: SQLModel maps `datetime` fields to its UTCDateTime column type. It only
accepts timezone-aware values, stores them as UTC, and returns them as UTC-aware
datetimes (even from SQLite). So every datetime in this app is aware and in UTC.
"""

from datetime import UTC, datetime
from enum import StrEnum

from sqlalchemy import Index
from sqlalchemy import text as sql_text
from sqlmodel import Field, SQLModel


def utc_now() -> datetime:
    return datetime.now(UTC)


class RoomStatus(StrEnum):
    occupied = "occupied"
    dirty = "dirty"
    ready = "ready"


class TaskKind(StrEnum):
    cleaning = "cleaning"
    towels = "towels"
    amenity = "amenity"
    note = "note"
    other = "other"


class TaskStatus(StrEnum):
    open = "open"
    done = "done"


class TaskSource(StrEnum):
    system = "system"
    staff = "staff"
    guest_ai = "guest_ai"


class EventType(StrEnum):
    checkout = "checkout"
    checkin = "checkin"


class RequestStatus(StrEnum):
    needs_review = "needs_review"
    processed = "processed"
    dismissed = "dismissed"


class Room(SQLModel, table=True):
    number: str = Field(primary_key=True)
    status: RoomStatus
    assignee: str | None = None
    arriving_today: bool = False
    last_event_at: datetime | None = None  # occurred_at of the last applied event


OPEN_CLEANING_TASK = sql_text("kind = 'cleaning' AND status = 'open'")


class Task(SQLModel, table=True):
    # The database itself guarantees at most one OPEN cleaning task per room:
    # a partial unique index, written out for SQLite and for Postgres.
    __table_args__ = (
        Index(
            "one_open_cleaning_task_per_room",
            "room_number",
            unique=True,
            sqlite_where=OPEN_CLEANING_TASK,
            postgresql_where=OPEN_CLEANING_TASK,
        ),
    )

    id: int | None = Field(default=None, primary_key=True)  # set by the database
    room_number: str = Field(foreign_key="room.number")
    kind: TaskKind
    description: str
    status: TaskStatus = TaskStatus.open
    source: TaskSource
    request_id: int | None = Field(default=None, foreign_key="guestrequest.id")  # its guest request
    created_at: datetime = Field(default_factory=utc_now)
    completed_at: datetime | None = None


class Event(SQLModel, table=True):
    event_id: str = Field(primary_key=True)
    type: EventType
    room: str  # deliberately not a foreign key: we also store events for unknown rooms
    occurred_at: datetime
    received_at: datetime = Field(default_factory=utc_now)
    applied: bool
    reason: str


class GuestRequest(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    room_number: str | None = Field(default=None, foreign_key="room.number")  # what the guest selected
    text: str
    status: RequestStatus
    review_reason: str | None = None  # why a person needs to look at it
    ai_output: str | None = None  # the AI's answer as JSON text, kept for debugging
    created_at: datetime = Field(default_factory=utc_now)
