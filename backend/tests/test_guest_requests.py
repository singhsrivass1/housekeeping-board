import pytest

from app.llm import LLMError, ParsedRequest
from app.schemas import TaskItem

TOWELS_TEXT = "Can I have extra towels, and please skip cleaning today?"


def towels_answer(room="101"):
    """What a good AI answer to TOWELS_TEXT looks like."""
    return ParsedRequest(
        room=room,
        items=[
            TaskItem(kind="towels", description="Extra towels"),
            TaskItem(kind="note", description="Skip cleaning today"),
        ],
        unclear=None,
    )


def test_valid_answer_creates_linked_tasks(client, fake_llm):
    fake_llm.result = towels_answer()
    response = client.post("/api/requests", json={"text": TOWELS_TEXT, "room": "101"})
    assert response.status_code == 201
    request = response.json()
    assert request["status"] == "processed"
    assert request["review_reason"] is None
    assert [(t["kind"], t["source"], t["request_id"]) for t in request["tasks"]] == [
        ("towels", "guest_ai", request["id"]),
        ("note", "guest_ai", request["id"]),
    ]

    # They are ordinary open tasks, so the existing room view shows them with no extra code.
    room = client.get("/api/rooms/101").json()
    assert [t["description"] for t in room["open_tasks"]] == ["Extra towels", "Skip cleaning today"]


def test_unknown_room_needs_review_and_creates_no_tasks(client, fake_llm):
    fake_llm.result = towels_answer(room="999")
    request = client.post("/api/requests", json={"text": TOWELS_TEXT}).json()
    assert request["status"] == "needs_review"
    assert request["review_reason"] == "The AI chose room 999, which doesn't exist."
    assert request["tasks"] == []


@pytest.mark.parametrize(
    "error, reason",
    [
        (LLMError("The AI call failed (ReadTimeout): timed out"), "The AI call failed (ReadTimeout): timed out"),
        (RuntimeError("something broke"), "The AI step failed unexpectedly (RuntimeError)."),
    ],
)
def test_ai_failure_needs_review_and_request_is_saved(client, fake_llm, error, reason):
    fake_llm.error = error
    response = client.post("/api/requests", json={"text": TOWELS_TEXT, "room": "101"})
    assert response.status_code == 201  # never an error for the guest
    request = response.json()
    assert request["status"] == "needs_review"
    assert request["review_reason"] == reason

    # It was saved: it's waiting in the review queue.
    queue = client.get("/api/requests", params={"status": "needs_review"}).json()
    assert [r["id"] for r in queue] == [request["id"]]


def test_unclear_answer_needs_review(client, fake_llm):
    fake_llm.result = ParsedRequest(
        room="101",
        items=[TaskItem(kind="other", description="Something about the minibar")],
        unclear="It isn't clear what the guest wants done with the minibar.",
    )
    request = client.post("/api/requests", json={"text": "the minibar thing", "room": "101"}).json()
    assert request["status"] == "needs_review"
    assert request["review_reason"] == (
        "The AI was unsure: It isn't clear what the guest wants done with the minibar."
    )
    assert request["tasks"] == []


def test_resolve_creates_tasks(client, fake_llm):
    fake_llm.error = LLMError("AI is not configured")
    request = client.post("/api/requests", json={"text": "Two more pillows please"}).json()
    assert request["status"] == "needs_review"

    body = {"room": "203", "items": [{"kind": "amenity", "description": "  Two more pillows  "}]}
    response = client.post(f"/api/requests/{request['id']}/resolve", json=body)
    assert response.status_code == 200
    resolved = response.json()
    assert resolved["status"] == "processed"
    assert [(t["room_number"], t["kind"], t["description"], t["source"]) for t in resolved["tasks"]] == [
        ("203", "amenity", "Two more pillows", "staff"),  # the description was trimmed
    ]


def test_dismiss(client, fake_llm):
    fake_llm.error = LLMError("AI is not configured")
    request = client.post("/api/requests", json={"text": "asdfgh"}).json()

    response = client.post(f"/api/requests/{request['id']}/dismiss")
    assert response.status_code == 200
    assert response.json()["status"] == "dismissed"
    assert client.get("/api/requests", params={"status": "needs_review"}).json() == []


def test_guest_requests_are_rate_limited_per_ip(client, fake_llm):
    fake_llm.error = LLMError("AI is not configured")
    guest = {"X-Forwarded-For": "203.0.113.7, 10.0.0.1"}  # the first entry is the guest; the rest are proxies
    for _ in range(10):
        assert client.post("/api/requests", json={"text": "Towels please"}, headers=guest).status_code == 201

    response = client.post("/api/requests", json={"text": "Towels please"}, headers=guest)
    assert response.status_code == 429
    assert response.json() == {"detail": "Too many requests, try again in a minute."}
    assert response.headers["Retry-After"] == "60"
    assert len(client.get("/api/requests").json()) == 10  # the refused one was not saved

    other_guest = {"X-Forwarded-For": "198.51.100.2"}
    assert client.post("/api/requests", json={"text": "Towels please"}, headers=other_guest).status_code == 201


def test_empty_text_returns_422(client, fake_llm):
    response = client.post("/api/requests", json={"text": "   "})
    assert response.status_code == 422
    assert response.json() == {"detail": "Request text can't be empty."}
    assert fake_llm.calls == []  # the AI was never asked
    assert client.get("/api/requests").json() == []  # and nothing was saved
