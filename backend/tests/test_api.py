from sqlmodel import Session, select

from app import domain
from app.models import Task, TaskKind, TaskSource, TaskStatus


def cleaning_tasks(room_json):
    return [task for task in room_json["open_tasks"] if task["kind"] == "cleaning"]


def test_full_cycle(client):
    # Room 101 is seeded as occupied.
    response = client.post("/api/rooms/101/checkout")
    assert response.status_code == 200
    room = response.json()
    assert room["status"] == "dirty"
    assert len(cleaning_tasks(room)) == 1

    response = client.post("/api/rooms/101/assign", json={"name": "Ana"})
    assert response.json()["assignee"] == "Ana"

    task_id = cleaning_tasks(room)[0]["id"]
    response = client.post(f"/api/tasks/{task_id}/complete")
    assert response.status_code == 200
    assert response.json()["status"] == "done"

    room = client.get("/api/rooms/101").json()
    assert room["status"] == "ready"
    assert room["assignee"] is None  # cleaning finished, so nobody is assigned any more
    assert room["open_tasks"] == []

    response = client.post("/api/rooms/101/checkin")
    assert response.status_code == 200
    assert response.json()["status"] == "occupied"


def test_invalid_transition_returns_409(client):
    # Room 104 is seeded as ready, so it can't be checked out.
    response = client.post("/api/rooms/104/checkout")
    assert response.status_code == 409
    assert response.json() == {"detail": "Room 104 is not occupied, so it can't be checked out."}


# The assignment's four sample events, in order.
SAMPLE_EVENTS = [
    {"event_id": "e1", "type": "checkout", "room": "101", "occurred_at": "2027-01-10T10:00:00Z"},
    {"event_id": "e1", "type": "checkout", "room": "101", "occurred_at": "2027-01-10T10:00:00Z"},
    {"event_id": "e2", "type": "checkin", "room": "102", "occurred_at": "2027-01-10T14:00:00Z"},
    {"event_id": "e3", "type": "checkout", "room": "102", "occurred_at": "2027-01-10T09:00:00Z"},
]


def test_sample_events_replay_cleanly_on_the_seed(client):
    # No setup: the seed has 101 occupied and 102 ready. Each event is posted on its own, as it would arrive.
    results = [client.post("/api/events", json=event).json()[0] for event in SAMPLE_EVENTS]
    assert [(r["outcome"], r["reason"]) for r in results] == [
        ("applied", "Applied: room 101 is now dirty."),
        ("duplicate", "Event e1 was already received, so it was ignored."),
        ("applied", "Applied: room 102 is now occupied."),
        ("stale", "stale"),  # 09:00 is older than e2's 14:00, so 102 stays occupied
    ]
    room_101 = client.get("/api/rooms/101").json()
    assert room_101["status"] == "dirty"
    assert [task["kind"] for task in room_101["open_tasks"]] == ["cleaning"]  # exactly one cleaning task
    assert client.get("/api/rooms/102").json()["status"] == "occupied"


def test_events_are_idempotent_and_ignore_stale(client, engine):
    response = client.post("/api/events", json=SAMPLE_EVENTS)  # all four in one request this time
    assert response.status_code == 200
    results = response.json()

    assert [(r["event"]["event_id"], r["outcome"]) for r in results] == [
        ("e1", "applied"),
        ("e1", "duplicate"),
        ("e2", "applied"),
        ("e3", "stale"),  # 09:00 is older than e2's 14:00
    ]
    assert results[1]["event"] == results[0]["event"]  # the duplicate returns the stored e1 unchanged
    assert results[3]["reason"] == "stale"

    room_101 = client.get("/api/rooms/101").json()
    assert room_101["status"] == "dirty"
    assert len(cleaning_tasks(room_101)) == 1
    # Also check the database directly: exactly one cleaning task ever, open or done.
    with Session(engine) as session:
        statement = select(Task).where(Task.room_number == "101", Task.kind == TaskKind.cleaning)
        assert len(session.exec(statement).all()) == 1

    assert client.get("/api/rooms/102").json()["status"] == "occupied"


def test_unknown_room_returns_404(client):
    response = client.get("/api/rooms/999")
    assert response.status_code == 404
    assert response.json() == {"detail": "Room 999 does not exist."}

    response = client.post("/api/rooms/999/checkout")
    assert response.status_code == 404


def test_event_for_unknown_room(client):
    event = {"event_id": "u1", "type": "checkout", "room": "999", "occurred_at": "2027-01-10T10:00:00Z"}
    response = client.post("/api/events", json=event)
    assert response.status_code == 200
    result = response.json()[0]
    assert result["outcome"] == "unknown_room"
    assert result["reason"] == "unknown room"
    assert result["event"]["applied"] is False


def test_checkout_event_for_ready_room_is_rejected(client):
    # Room 104 is seeded as ready, so a checkout can't apply.
    event = {"event_id": "r1", "type": "checkout", "room": "104", "occurred_at": "2027-01-10T10:00:00Z"}
    result = client.post("/api/events", json=event).json()[0]
    assert result["outcome"] == "rejected"
    assert result["reason"] == "Room 104 is not occupied, so it can't be checked out."

    room = client.get("/api/rooms/104").json()
    assert room["status"] == "ready"
    assert room["open_tasks"] == []


def test_repeated_event_id_is_duplicate_and_changes_nothing(client):
    event = {"event_id": "d1", "type": "checkout", "room": "101", "occurred_at": "2027-01-10T10:00:00Z"}
    first = client.post("/api/events", json=event).json()[0]
    assert first["outcome"] == "applied"
    room_after_first = client.get("/api/rooms/101").json()

    # The same event delivered again in a separate request, like a retry.
    second = client.post("/api/events", json=event).json()[0]
    assert second["outcome"] == "duplicate"
    assert second["event"] == first["event"]  # the stored event comes back unchanged
    assert client.get("/api/rooms/101").json() == room_after_first  # no state change


def test_demo_reset_needs_the_token(client, monkeypatch):
    monkeypatch.delenv("DEMO_RESET_TOKEN", raising=False)
    assert client.post("/api/demo/reset").status_code == 404  # no token configured: no reset at all

    monkeypatch.setenv("DEMO_RESET_TOKEN", "s3cret")
    assert client.post("/api/demo/reset").status_code == 403
    response = client.post("/api/demo/reset", headers={"X-Demo-Token": "wrong"})
    assert response.status_code == 403
    assert response.json() == {"detail": "Missing or wrong X-Demo-Token header."}

    client.post("/api/rooms/101/checkout")  # change something, so the reset has work to do
    response = client.post("/api/demo/reset", headers={"X-Demo-Token": "s3cret"})
    assert response.status_code == 200
    assert next(room for room in response.json() if room["number"] == "101")["status"] == "occupied"


def test_staff_list(client):
    assert client.get("/api/staff").json() == ["Ana", "Ben", "Carla", "Dev"]


def test_health_is_cheap(client, fake_llm):
    assert client.get("/api/health").json() == {"status": "ok"}
    assert client.head("/api/health").status_code == 200  # some uptime pingers send HEAD
    assert fake_llm.calls == []  # it never touches the AI


def test_concurrent_checkout_never_creates_a_second_cleaning_task(client, engine, monkeypatch):
    # Simulate the race: another request has just created room 101's open cleaning task,
    # but our "is there one already?" check ran a moment earlier and saw nothing.
    with Session(engine) as session:
        session.add(
            Task(room_number="101", kind=TaskKind.cleaning, description="Clean", source=TaskSource.system)
        )
        session.commit()
    monkeypatch.setattr(domain, "_open_cleaning_task", lambda session, room_number: None)

    response = client.post("/api/rooms/101/checkout")
    assert response.status_code == 409  # a clear conflict, not a 500
    assert response.json() == {"detail": "Room 101 was just checked out by another request."}

    # The same race through an event: stored as rejected, with the reason.
    event = {"event_id": "c1", "type": "checkout", "room": "101", "occurred_at": "2027-01-10T10:00:00Z"}
    result = client.post("/api/events", json=event).json()[0]
    assert result["outcome"] == "rejected"
    assert result["reason"] == "Room 101 was just checked out by another request."

    with Session(engine) as session:
        statement = select(Task).where(
            Task.room_number == "101", Task.kind == TaskKind.cleaning, Task.status == TaskStatus.open
        )
        assert len(session.exec(statement).all()) == 1

def test_checkin_clears_arriving_today(client):
    rooms = client.get("/api/rooms").json()
    room = next(r for r in rooms if r["status"] == "ready" and r["arriving_today"])

    response = client.post(f"/api/rooms/{room['number']}/checkin")
    assert response.status_code == 200
    assert response.json()["status"] == "occupied"
    assert response.json()["arriving_today"] is False