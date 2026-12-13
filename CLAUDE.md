# Hotel housekeeping app

FastAPI back end plus a small React front end. An AI step turns guests' free-text requests into tasks.

## Architecture

- `backend/app/main.py` creates the FastAPI app, seeds the DB on startup if it is empty, maps errors to HTTP codes, and serves the built frontend (`frontend/dist`) at `/` with an SPA fallback, so production is one service on one URL.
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

### Front end (`frontend/`: React, Vite, TypeScript, Tailwind; no UI or state library)

- `src/api.ts` is the only place that calls the backend; on error it throws the backend's `detail` message. `src/types.ts` mirrors the API schemas.
- `src/usePoll.ts` loads data, refreshes it on a timer (the board every 10 s), and exposes `reload()` for after actions.
- `src/navigation.ts` is a tiny router (`/` board, `/request` guest form, `/review` review queue).
- `src/components/`: one file per screen (`Board`, `RoomSheet`, `RequestScreen`, `ReviewScreen`) plus `ui.tsx` for shared pieces.

## Rule

**All state changes go through `domain.py`; routes stay thin.** A route may parse input, call domain functions, and return the result. Nothing else.

## Run and test

Back end (from `backend/`):

```bash
py -3.12 -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt

uvicorn app.main:app --reload     # API on http://127.0.0.1:8000, docs at /docs
pytest                            # each test uses a fresh in-memory database
```

Front end (from `frontend/`, Node 20+):

```bash
npm install
npm run dev      # development: http://localhost:5173, forwards /api to the backend on port 8000
npm run build    # type-check and build into frontend/dist
npm run lint     # oxlint
```

Production, one service: `npm run build` in `frontend/`, then start uvicorn as above and open http://127.0.0.1:8000.

`POST /api/demo/reset` wipes the database and reloads the demo rooms.
