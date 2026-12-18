# Hotel housekeeping app

FastAPI back end plus a small React front end. An AI step turns guests' free-text requests into tasks.

## Architecture

- `backend/app/main.py` creates the FastAPI app, seeds the DB on startup if it is empty, maps errors to HTTP codes, and serves the built frontend (`frontend/dist`) at `/` with an SPA fallback, so production is one service on one URL.
- `backend/app/domain.py` holds every business rule and every state change, as plain functions that take a session.
- `backend/app/routes/` are thin HTTP wrappers that only call `domain.py`.
- `backend/app/models.py` has the SQLModel tables (Room, Task, Event, GuestRequest); `schemas.py` has the request/response models.
- `backend/app/llm.py` is the AI behind one method, `parse_request(text, room_hint, valid_rooms) -> ParsedRequest`: `GeminiProvider` (google-genai, JSON-schema output, 10 s timeout, no retries), `NotConfiguredProvider` (no key), and `FakeProvider` (tests override the `get_llm` dependency with it). `domain.submit_guest_request` saves the request first, validates every AI answer with its own rules, and turns any AI problem into `needs_review`, never an error.
- Config comes from the environment, and locally from `backend/.env` (gitignored; never commit or log the key; `backend/.env.example` lists the names): `GEMINI_API_KEY`, optional `GEMINI_MODEL` (default `gemini-3.5-flash-lite`), optional `DATABASE_URL`. It is read once per server start.
- Database: the SQLite file `backend/housekeeping.db` by default, Postgres when `DATABASE_URL` is set (Neon in production; psycopg 3). Tests always use in-memory SQLite.
- A partial unique index allows at most one open cleaning task per room (declared for SQLite and Postgres).
- No migrations: after changing models, delete `backend/housekeeping.db` (on Postgres, drop the tables and enum types); it is recreated and reseeded on startup.
- All datetimes are timezone-aware UTC (SQLModel's `UTCDateTime` column type enforces this); incoming event times must include a timezone.
- SQLite foreign keys are enforced: `db.enable_foreign_keys` runs `PRAGMA foreign_keys=ON` on every SQLite connection (the test engine too). Postgres always enforces them.
- `GET /api/staff` returns the fixed staff list (`domain.STAFF`), used for quick picks. `GET`/`HEAD /api/health` never touches the database or the AI, so an uptime pinger can call it.
- Deployment: `render.yaml` (Render free web service; one build installs the back end and builds the front end, then uvicorn serves both on `$PORT`).
- `POST /api/events` returns one result per event: `outcome` (applied | duplicate | stale | unknown_room | rejected), `reason`, and the stored `event`.
- Errors: `DomainError` -> 409, `NotFoundError` -> 404, `InvalidInputError` / bad request -> 422. Body is always `{"detail": "..."}`.

### Front end (`frontend/`: React, Vite, TypeScript, Tailwind; no UI or state library)

- `src/api.ts` is the only place that calls the backend; on error it throws the backend's `detail` message. `src/types.ts` mirrors the API schemas.
- `src/usePoll.ts` loads data, refreshes it on a timer (the board every 10 s), and exposes `reload()` for after actions.
- `src/navigation.ts` is a tiny router (`/` board, `/request` guest form, `/review` review queue, `/manager` manager dashboard).
- `src/components/`: one file per screen (`Board`, `RoomSheet`, `RequestScreen`, `ReviewScreen`) plus `ui.tsx` for shared pieces.
- `src/manager/` is the manager dashboard's logic (mock data only, no backend yet), all pure functions tested with Vitest (`*.test.ts`):
  - `mockData.ts` makes a seeded 500-room hotel from a passed-in `now` (never the clock).
  - `priority.ts` has `scoreRoom` / `isOverdue`, with every weight in `WEIGHTS`.
  - `assign.ts` has `suggestCleanNext` (most urgent first, to the least-loaded cleaner; the home floor breaks ties, so loads stay within 1) and `cleanerWorkload`.
  - `state.ts` is the page's one `useReducer`: rooms, cleaners, filters, tab, open room.
  - `selectors.ts` works out what the page shows (ranked queue, counts, filters); components call these inside `useMemo`.
- `src/components/manager/` lays out the `/manager` page and only dispatches actions; no rules live there.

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

Front end (from `frontend/`, Node 22.12+):

```bash
npm install
npm run dev      # development: http://localhost:5173, forwards /api to the backend on port 8000
npm run build    # type-check and build into frontend/dist
npm run lint     # oxlint
npm test         # vitest (src/manager)
```

Production, one service: `npm run build` in `frontend/`, then start uvicorn as above and open http://127.0.0.1:8000.

`POST /api/demo/reset` wipes the database and reloads the demo rooms. It needs the header `X-Demo-Token` equal to the env var `DEMO_RESET_TOKEN`; when that variable is unset, the endpoint returns 404.

`POST /api/requests` is rate-limited to 10 per minute per client IP (`app/rate_limit.py`, in memory; the IP is the first entry of `X-Forwarded-For`, because Render sits behind a proxy).
