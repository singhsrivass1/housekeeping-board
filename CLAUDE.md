# Hotel housekeeping app

Step 1: back end only (no front end, no AI yet).

## Architecture

- `backend/app/main.py` creates the FastAPI app, seeds the DB on startup if it is empty, and maps errors to HTTP codes.
- `backend/app/domain.py` holds every business rule and every state change, as plain functions that take a session.
- `backend/app/routes/` are thin HTTP wrappers that only call `domain.py`.
- `backend/app/models.py` has the SQLModel tables (Room, Task, Event); `schemas.py` has the request/response models.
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
