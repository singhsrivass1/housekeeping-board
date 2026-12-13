"""All state changes live here, as plain functions that take a database session.

Rules of this module:
- Routes call these functions and do nothing else.
- Each public function that changes data commits once, at the end.
- Validation happens before any change, so a raised error leaves nothing half-done.
- Objects loaded through the session are tracked: changing an attribute is enough.
  session.add() is only needed for brand-new objects.
"""

from datetime import UTC

from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.models import (
    Event,
    EventType,
    Room,
    RoomStatus,
    Task,
    TaskKind,
    TaskSource,
    TaskStatus,
    utc_now,
)
from app.schemas import EventIn, EventOut, EventOutcome, EventResult, RoomOut, TaskOut


class DomainError(Exception):
    """A business rule was broken, e.g. checking out a room that isn't occupied. HTTP 409."""


class NotFoundError(Exception):
    """The room or task doesn't exist. HTTP 404."""


class InvalidInputError(Exception):
    """Input the schema accepts but the rules don't, e.g. a blank name. HTTP 422."""


# ---------- reads ----------

def list_rooms(session: Session) -> list[RoomOut]:
    """Rooms arriving today first, then by room number."""
    statement = select(Room).order_by(Room.arriving_today.desc(), Room.number)
    rooms = session.exec(statement).all()
    return [_room_view(session, room) for room in rooms]


def get_room(session: Session, number: str) -> RoomOut:
    return _room_view(session, _find_room(session, number))


# ---------- room changes ----------

def check_out(session: Session, number: str) -> Room:
    room = _find_room(session, number)
    _check_out(session, room)
    session.commit()
    return room


def check_in(session: Session, number: str) -> Room:
    room = _find_room(session, number)
    _check_in(room)
    session.commit()
    return room


def assign_cleaner(session: Session, number: str, name: str) -> Room:
    room = _find_room(session, number)
    name = name.strip()
    if not name:
        raise InvalidInputError("Cleaner name can't be empty.")
    room.assignee = name
    session.commit()
    return room


# ---------- task changes ----------

def complete_task(session: Session, task_id: int) -> Task:
    task = session.get(Task, task_id)
    if task is None:
        raise NotFoundError(f"Task {task_id} does not exist.")
    if task.status == TaskStatus.done:
        raise DomainError(f"Task {task_id} is already done.")

    task.status = TaskStatus.done
    task.completed_at = utc_now()

    # Finishing the cleaning makes a dirty room ready for the next guest.
    if task.kind == TaskKind.cleaning:
        room = session.get(Room, task.room_number)
        if room.status == RoomStatus.dirty:
            room.status = RoomStatus.ready
            room.assignee = None  # the cleaning is finished, so nobody is assigned any more

    session.commit()
    return task


# ---------- events from the property management system ----------

def ingest_event(session: Session, event_in: EventIn) -> EventResult:
    """Record an external checkout/checkin event and apply it if it makes sense.

    Never raises for a bad event: the result says what happened (outcome) and why (reason).
    """
    # Same event delivered twice: return what we stored the first time, change nothing.
    existing = session.get(Event, event_in.event_id)
    if existing is not None:
        return _duplicate_result(existing)

    occurred_at = event_in.occurred_at.astimezone(UTC)  # e.g. "+02:00" becomes UTC
    event = Event(
        event_id=event_in.event_id,
        type=event_in.type,
        room=event_in.room,
        occurred_at=occurred_at,
        applied=False,
        reason="",
    )
    room = session.get(Room, event_in.room)

    if room is None:
        outcome = EventOutcome.unknown_room
        event.reason = "unknown room"
    elif room.last_event_at is not None and occurred_at < room.last_event_at:
        outcome = EventOutcome.stale
        event.reason = "stale"
    else:
        try:
            if event.type == EventType.checkout:
                _check_out(session, room)
            else:
                _check_in(room)
        except DomainError as error:
            outcome = EventOutcome.rejected
            event.reason = str(error)
        else:
            room.last_event_at = occurred_at
            event.applied = True
            outcome = EventOutcome.applied
            event.reason = f"Applied: room {room.number} is now {room.status}."

    session.add(event)
    try:
        session.commit()
    except IntegrityError:
        # Race: another request stored this event_id after our check at the top.
        # Roll back everything this call changed (room, task, event) and report theirs.
        session.rollback()
        stored = session.get(Event, event_in.event_id)
        if stored is None:
            raise  # some other constraint failed: a real bug, so don't hide it
        return _duplicate_result(stored)

    return EventResult(outcome=outcome, reason=event.reason, event=EventOut.model_validate(event))


# ---------- demo data ----------

# (number, status, assignee, arriving_today)
SEED_ROOMS = [
    ("101", RoomStatus.occupied, None, False),
    ("102", RoomStatus.occupied, None, False),
    ("103", RoomStatus.dirty, "Ana", False),
    ("104", RoomStatus.ready, None, True),
    ("105", RoomStatus.occupied, None, False),
    ("201", RoomStatus.dirty, None, True),
    ("202", RoomStatus.ready, None, False),
    ("203", RoomStatus.occupied, None, False),
    ("204", RoomStatus.dirty, "Ben", False),
    ("205", RoomStatus.ready, None, False),
]

# Extra, non-cleaning tasks: (room_number, kind, description).
# Cleaning tasks are NOT listed here: they are created for every dirty room automatically.
SEED_EXTRA_TASKS = [
    ("105", TaskKind.towels, "Two extra bath towels"),
    ("203", TaskKind.amenity, "Extra pillows"),
]


def seed_if_empty(session: Session) -> None:
    if session.exec(select(Room)).first() is None:
        _add_seed_data(session)
        session.commit()


def reset_demo(session: Session) -> None:
    """Delete everything and load the demo data again."""
    for model in (Task, Event, Room):
        for row in session.exec(select(model)).all():
            session.delete(row)
    session.flush()  # send the deletes before re-adding rooms with the same numbers
    _add_seed_data(session)
    session.commit()


# ---------- private helpers ----------

def _find_room(session: Session, number: str) -> Room:
    room = session.get(Room, number)
    if room is None:
        raise NotFoundError(f"Room {number} does not exist.")
    return room


def _check_out(session: Session, room: Room) -> None:
    """The checkout rule, without committing (so ingest_event can reuse it)."""
    if room.status != RoomStatus.occupied:
        raise DomainError(f"Room {room.number} is not occupied, so it can't be checked out.")
    room.status = RoomStatus.dirty
    # Defensive: never create a second open cleaning task for the same room.
    if _open_cleaning_task(session, room.number) is None:
        session.add(_new_cleaning_task(room.number))


def _check_in(room: Room) -> None:
    """The check-in rule, without committing."""
    if room.status != RoomStatus.ready:
        raise DomainError(f"Room {room.number} is not ready, so it can't be checked in.")
    room.status = RoomStatus.occupied


def _open_cleaning_task(session: Session, room_number: str) -> Task | None:
    statement = select(Task).where(
        Task.room_number == room_number,
        Task.kind == TaskKind.cleaning,
        Task.status == TaskStatus.open,
    )
    return session.exec(statement).first()


def _new_cleaning_task(room_number: str) -> Task:
    return Task(
        room_number=room_number,
        kind=TaskKind.cleaning,
        description="Clean room after checkout",
        source=TaskSource.system,
    )


def _duplicate_result(stored: Event) -> EventResult:
    return EventResult(
        outcome=EventOutcome.duplicate,
        reason=f"Event {stored.event_id} was already received, so it was ignored.",
        event=EventOut.model_validate(stored),
    )


def _room_view(session: Session, room: Room) -> RoomOut:
    statement = (
        select(Task)
        .where(Task.room_number == room.number, Task.status == TaskStatus.open)
        .order_by(Task.created_at)
    )
    open_tasks = session.exec(statement).all()
    return RoomOut(
        number=room.number,
        status=room.status,
        assignee=room.assignee,
        arriving_today=room.arriving_today,
        last_event_at=room.last_event_at,
        open_tasks=[TaskOut.model_validate(task) for task in open_tasks],
    )


def _add_seed_data(session: Session) -> None:
    for number, status, assignee, arriving_today in SEED_ROOMS:
        session.add(
            Room(number=number, status=status, assignee=assignee, arriving_today=arriving_today)
        )
        if status == RoomStatus.dirty:
            session.add(_new_cleaning_task(number))
    for room_number, kind, description in SEED_EXTRA_TASKS:
        session.add(
            Task(room_number=room_number, kind=kind, description=description, source=TaskSource.staff)
        )
