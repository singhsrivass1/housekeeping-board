"""Request and response models (what the API accepts and returns)."""

from datetime import datetime
from enum import StrEnum

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

from app.models import EventType, RequestStatus, RoomStatus, TaskKind, TaskSource, TaskStatus


# ---------- requests ----------

class AssignIn(BaseModel):
    name: str


class EventIn(BaseModel):
    event_id: str = Field(min_length=1)
    type: EventType
    room: str = Field(min_length=1)
    occurred_at: AwareDatetime  # must include a timezone, e.g. "...Z"; otherwise 422


class TaskItem(BaseModel):
    """One task to create: from the AI's answer, or from staff resolving a request."""

    model_config = ConfigDict(str_strip_whitespace=True)  # trim surrounding spaces

    kind: TaskKind
    description: str = Field(min_length=1, max_length=200)


class GuestRequestIn(BaseModel):
    text: str
    room: str | None = Field(default=None, min_length=1)  # the room the guest selected, if any


class ResolveIn(BaseModel):
    room: str
    items: list[TaskItem]


# ---------- responses ----------

class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)  # allow building from a Task row

    id: int
    room_number: str
    kind: TaskKind
    description: str
    status: TaskStatus
    source: TaskSource
    request_id: int | None
    created_at: datetime
    completed_at: datetime | None


class RoomOut(BaseModel):
    number: str
    status: RoomStatus
    assignee: str | None
    arriving_today: bool
    last_event_at: datetime | None
    open_tasks: list[TaskOut]


class EventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    event_id: str
    type: EventType
    room: str
    occurred_at: datetime
    received_at: datetime
    applied: bool
    reason: str


class EventOutcome(StrEnum):
    applied = "applied"
    duplicate = "duplicate"  # this event_id was received before, so nothing changed
    stale = "stale"  # older than the last event applied to the room
    unknown_room = "unknown_room"
    rejected = "rejected"  # the transition isn't allowed, e.g. checking out a ready room


class EventResult(BaseModel):
    """What happened to one posted event."""

    outcome: EventOutcome
    reason: str
    event: EventOut  # the stored event; for a duplicate, the one stored the first time


class GuestRequestOut(BaseModel):
    id: int
    room_number: str | None
    text: str
    status: RequestStatus
    review_reason: str | None
    ai_output: str | None
    created_at: datetime
    tasks: list[TaskOut]  # the tasks created from this request, by the AI or by staff
