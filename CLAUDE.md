# Hotel housekeeping app

Back end only so far (no front end). An AI step turns guests' free-text requests into tasks.

## Architecture

- `backend/app/main.py` creates the FastAPI app, seeds the DB on startup if it is empty, and maps errors to HTTP codes.
- `backend/app/domain.py` holds every business rule and every state change, as plain functions that take a session.
- `backend/app/routes/` are thin HTTP wrappers that only call `domain.py`.
- `backend/app/models.py` has the SQLModel tables (Room, Task, Event, GuestRequest); `schemas.py` has the request/response models.
- `backend/app/llm.py` is the AI behind one method, `parse_request(text, room_hint, valid_rooms) -> ParsedRequest`: `GeminiProvider` (google-genai, JSON-schema output, 10 s timeout, no retries), `NotConfiguredProvider` (no key), and `FakeProvider` (tests override the `get_llm` dependency with it). `domain.submit_guest_request` saves the request first, validates every AI answer with its own rules, and turns any AI problem into `needs_review`, never an error.
- AI config lives in `backend/.env` (gitignored; never commit or log the key): `GEMINI_API_KEY`, optional `GEMINI_MODEL` (default `gemini-3.5-flash-lite`). It is read once per server start.
- A partial unique index allows at most one open cleaning task per room.
- No migrations: after changing models, delete `backend/housekeeping.db`; it is recreated and reseeded on startup.
- SQLite file: `backend/housekeeping.db`. All datetimes are timezone-aware UTC (SQLModel's `UTCDateTime` column type enforces this); incoming event times must include a timezone.
- SQLite foreign keys are enforced: `db.enable_foreign_keys` runs `PRAGMA foreign_keys=ON` on every connection (the test engine too).
- `POST /api/events` returns one result per event: `outcome` (applied | duplicate | stale | unknown_room | rejected), `reason`, and the stored `event`.
- Errors: `DomainError` -> 409, `NotFoundError` -> 404, `InvalidInputError` / bad request -> 422. Body is always `{"detail": "..."}`.

## Rule

**All state changes go through `domain.py`; routes stay thin.** A route may parse input, call domain functions, and return the result. Nothing else.

## Run and test (from `backend/`)

```bash
py -3.12 -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt

uvicorn app.main:app --reload     # API on http://127.0.0.1:8000, docs at /docs
pytest                            # each test uses a fresh in-memory database
```

`POST /api/demo/reset` wipes the database and reloads the demo rooms.
