"""All state changes live here, as plain functions that take a database session.

Rules of this module:
- Routes call these functions and do nothing else.
- Each public function that changes data commits at the end. (submit_guest_request also
  commits early, so the request is saved before the AI is called.)
- Validation happens before any change, so a raised error leaves nothing half-done.
- Objects loaded through the session are tracked: changing an attribute is enough.
  session.add() is only needed for brand-new objects.
"""

from datetime import UTC

from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, select

from app.llm import LLMError, LLMProvider, ParsedRequest
from app.models import (
    Event,
    EventType,
    GuestRequest,
    RequestStatus,
    Room,
    RoomStatus,
    Task,
    TaskKind,
    TaskSource,
    TaskStatus,
    utc_now,
)
from app.schemas import (
    EventIn,
    EventOut,
    EventOutcome,
    EventResult,
    GuestRequestOut,
    RoomOut,
    TaskItem,
    TaskOut,
)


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


# ---------- guest requests (the AI feature) ----------

MAX_REQUEST_LENGTH = 500


def list_guest_requests(session: Session, status: RequestStatus | None) -> list[GuestRequestOut]:
    """Oldest first, so the review queue is worked in order."""
    statement = select(GuestRequest).order_by(GuestRequest.created_at, GuestRequest.id)
    if status is not None:
        statement = statement.where(GuestRequest.status == status)
    return [_request_view(session, request) for request in session.exec(statement).all()]


def get_guest_request(session: Session, request_id: int) -> GuestRequestOut:
    return _request_view(session, _find_request(session, request_id))


def submit_guest_request(
    session: Session, text: str, room_hint: str | None, llm: LLMProvider
) -> GuestRequest:
    """Save a guest's free-text request, then let the AI turn it into tasks if it safely can.

    AI problems never raise: the request is already saved, so it simply waits for a person.
    """
    text = text.strip()
    if not text:
        raise InvalidInputError("Request text can't be empty.")
    if len(text) > MAX_REQUEST_LENGTH:
        raise InvalidInputError(f"Request text can't be longer than {MAX_REQUEST_LENGTH} characters.")
    if room_hint is not None:
        _find_room(session, room_hint)  # 404 if the selected room doesn't exist

    # 1. Save it first, so it survives whatever happens next.
    request = GuestRequest(
        room_number=room_hint,
        text=text,
        status=RequestStatus.needs_review,
        review_reason="processing",
    )
    session.add(request)
    session.commit()

    # 2. Ask the AI. Any failure at all means a person reviews it.
    valid_rooms = list(session.exec(select(Room.number).order_by(Room.number)).all())
    try:
        parsed = llm.parse_request(text, room_hint, valid_rooms)
    except LLMError as error:
        return _send_to_review(session, request, str(error), ai_output=error.raw_output)
    except Exception as error:  # a bug or an unexpected SDK error: still not the guest's problem
        reason = f"The AI step failed unexpectedly ({type(error).__name__})."
        return _send_to_review(session, request, reason)
    ai_output = parsed.model_dump_json()

    # Staff may have resolved or dismissed it while we waited for the AI; their decision wins.
    session.refresh(request)
    if request.status != RequestStatus.needs_review:
        return request

    # 3. Check the answer with our own rules, whatever the AI says.
    room = parsed.room or room_hint  # the AI's room, otherwise the one the guest selected
    reason = _review_reason(parsed, room, room_hint, valid_rooms)
    if reason is not None:
        return _send_to_review(session, request, reason, ai_output=ai_output)

    # 4. All good: create the tasks, linked back to this request.
    _add_tasks(session, request.id, room, parsed.items, TaskSource.guest_ai)
    request.status = RequestStatus.processed
    request.review_reason = None
    request.ai_output = ai_output
    try:
        session.commit()
    except IntegrityError:
        # The one rule new tasks can break: at most one open cleaning task per room.
        session.rollback()
        reason = f"Room {room} can only have one open cleaning task."
        return _send_to_review(session, request, reason, ai_output=ai_output)
    return request


def resolve_guest_request(
    session: Session, request_id: int, room_number: str, items: list[TaskItem]
) -> GuestRequest:
    """A person decides what the request means and creates its tasks by hand."""
    request = _find_request(session, request_id)
    if request.status != RequestStatus.needs_review:
        raise DomainError(f"Request {request_id} is already {request.status}.")
    _find_room(session, room_number)  # 404 if the room doesn't exist
    if not items:
        raise InvalidInputError("Add at least one task.")

    _add_tasks(session, request.id, room_number, items, TaskSource.staff)
    request.status = RequestStatus.processed
    try:
        session.commit()
    except IntegrityError:
        session.rollback()  # the one rule new tasks can break: one open cleaning task per room
        raise DomainError(f"Room {room_number} can only have one open cleaning task.")
    return request


def dismiss_guest_request(session: Session, request_id: int) -> GuestRequest:
    request = _find_request(session, request_id)
    if request.status != RequestStatus.needs_review:
        raise DomainError(f"Request {request_id} is already {request.status}.")
    request.status = RequestStatus.dismissed
    session.commit()
    return request


# ---------- demo data ----------

# The housekeeping team, offered as quick picks when assigning a cleaner. A fixed list for now.
STAFF = ["Ana", "Ben", "Carla", "Dev"]


def list_staff() -> list[str]:
    return list(STAFF)


# (number, status, assignee, arriving_today). 101 starts occupied and 102 ready, so the sample
# events (check out 101, the same again, check in 102, a stale checkout of 102) replay cleanly.
SEED_ROOMS = [
    ("101", RoomStatus.occupied, None, False),
    ("102", RoomStatus.ready, None, False),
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
    # Children before parents, because foreign keys are enforced:
    # tasks point at requests and rooms, and requests point at rooms.
    for model in (Task, Event, GuestRequest, Room):
        for row in session.exec(select(model)).all():
            session.delete(row)
        session.flush()  # send this table's deletes before moving on to the next one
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
    # A room may have only one open cleaning task. We check first, and the database's
    # unique index catches the rare case where another request slips in between.
    if _open_cleaning_task(session, room.number) is None:
        session.add(_new_cleaning_task(room.number))
        try:
            session.flush()  # send it now, so the index objects here rather than at commit
        except IntegrityError:
            # Another request created this room's open cleaning task a moment ago,
            # i.e. it checked the room out first. Undo our changes and report a conflict.
            session.rollback()
            raise DomainError(f"Room {room.number} was just checked out by another request.")
def _check_in(room: Room) -> None:
    """The check-in rule, without committing."""
    if room.status != RoomStatus.ready:
        raise DomainError(f"Room {room.number} is not ready, so it can't be checked in.")
    room.status = RoomStatus.occupied
    room.arriving_today = False   # use the real field name; for a date field, set it to None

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


def _find_request(session: Session, request_id: int) -> GuestRequest:
    request = session.get(GuestRequest, request_id)
    if request is None:
        raise NotFoundError(f"Request {request_id} does not exist.")
    return request


def _review_reason(
    parsed: ParsedRequest, room: str | None, room_hint: str | None, valid_rooms: list[str]
) -> str | None:
    """Why a person must look at the AI's answer, or None if it's safe to act on."""
    if parsed.unclear:
        return f"The AI was unsure: {parsed.unclear}"
    if room is None:
        return "The AI couldn't tell which room this is for."
    if room not in valid_rooms:
        return f"The AI chose room {room}, which doesn't exist."
    if room_hint is not None and room != room_hint:
        return f"The guest selected room {room_hint}, but the AI thinks it's for room {room}."
    if not parsed.items:
        return "The AI found nothing to do in this request."
    return None


def _send_to_review(
    session: Session, request: GuestRequest, reason: str, ai_output: str | None = None
) -> GuestRequest:
    request.status = RequestStatus.needs_review
    request.review_reason = reason
    request.ai_output = ai_output
    session.commit()
    return request


def _add_tasks(
    session: Session, request_id: int, room_number: str, items: list[TaskItem], source: TaskSource
) -> None:
    for item in items:
        session.add(
            Task(
                room_number=room_number,
                kind=item.kind,
                description=item.description,
                source=source,
                request_id=request_id,
            )
        )


def _request_view(session: Session, request: GuestRequest) -> GuestRequestOut:
    statement = select(Task).where(Task.request_id == request.id).order_by(Task.created_at, Task.id)
    tasks = session.exec(statement).all()
    return GuestRequestOut(
        id=request.id,
        room_number=request.room_number,
        text=request.text,
        status=request.status,
        review_reason=request.review_reason,
        ai_output=request.ai_output,
        created_at=request.created_at,
        tasks=[TaskOut.model_validate(task) for task in tasks],
    )


def _room_view(session: Session, room: Room) -> RoomOut:
    statement = (
        select(Task)
        .where(Task.room_number == room.number, Task.status == TaskStatus.open)
        .order_by(Task.created_at, Task.id)  # id breaks ties between tasks created together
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
