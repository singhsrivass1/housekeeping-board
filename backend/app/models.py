"""Database tables.

Datetimes: SQLModel maps `datetime` fields to its UTCDateTime column type. It only
accepts timezone-aware values, stores them as UTC, and returns them as UTC-aware
datetimes (even from SQLite). So every datetime in this app is aware and in UTC.
"""

from datetime import UTC, datetime
from enum import StrEnum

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


class Room(SQLModel, table=True):
    number: str = Field(primary_key=True)
    status: RoomStatus
    assignee: str | None = None
    arriving_today: bool = False
    last_event_at: datetime | None = None  # occurred_at of the last applied event


class Task(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)  # set by the database
    room_number: str = Field(foreign_key="room.number")
    kind: TaskKind
    description: str
    status: TaskStatus = TaskStatus.open
    source: TaskSource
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
