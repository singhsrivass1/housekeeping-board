# Hotel housekeeping

A small app for a hotel's housekeeping team. Staff get a mobile board of rooms (dirty, ready, occupied) with their tasks. Guests type requests in plain words, such as "Can I have extra towels, and please skip cleaning today?", and an AI turns them into tasks for the right room. Anything the AI isn't sure about goes to a staff review queue instead.

**Live demo:** https://hotel-housekeeping-kdck.onrender.com/

<p>
  <img src="docs/screenshots/board.png" width="190" alt="The board">
  <img src="docs/screenshots/room-sheet-guest-request.png" width="190" alt="A room with a guest's request">
  <img src="docs/screenshots/guest-request-result.png" width="190" alt="A guest request, turned into tasks">
  <img src="docs/screenshots/review.png" width="190" alt="The review queue">
</p>

## Run locally

Needs Python 3.12 and Node 22.12 or newer (Vitest needs it; Render uses Node 24).

Back end, from `backend/`:

```bash
py -3.12 -m venv .venv            # macOS/Linux: python3.12 -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload     # http://127.0.0.1:8000
pytest                            # the tests
```

To use the AI, copy `backend/.env.example` to `backend/.env` and add a Gemini API key. Without one, the app still works and every guest request goes to staff review.

Front end, from `frontend/`, in a second terminal:

```bash
npm install
npm run dev                       # http://localhost:5173, forwards /api to the back end
```

Or run it as one service, like production: `npm run build` in `frontend/`, then start uvicorn and open http://127.0.0.1:8000.

## Architecture

- **Back end:** FastAPI and SQLModel. Every state change lives in `backend/app/domain.py`; the route modules only call it.
- **Database:** SQLite locally, Postgres (Neon) when `DATABASE_URL` is set.
- **AI:** `backend/app/llm.py` puts Gemini behind a one-method interface, with a fake for tests.
- **Front end:** React, Vite, TypeScript and Tailwind, built into `frontend/dist` and served by FastAPI. That makes production one service on one URL.
- **Manager dashboard** (`/manager`, front end only for now): a desktop-first page over a seeded 500-room demo hotel, with a ranked "Needs action" queue, a floor grid, and per-cleaner "Clean next" suggestions ([screenshot](docs/screenshots/manager-queue.png)). Its rules are pure functions in `frontend/src/manager/`, tested with Vitest. Changes stay in the browser tab.

## Key decisions

- A guest request is saved before the AI is called, so nothing is lost if the AI or the server fails.
- The AI's answer is checked by our own code: the room must exist and match the guest's selection, and nothing may be unclear. Anything doubtful goes to staff review. An AI failure never reaches the guest as an error.
- Check-in and check-out events are idempotent, and stale events are ignored. A database index allows at most one open cleaning task per room.
- No UI or state library: a typed fetch wrapper, one polling hook and a tiny router.
- Light protection for a public demo: guest requests are limited to 10 a minute per IP, and the demo reset needs a secret token.
- Deployment: `render.yaml` for a free Render web service, with a free Neon Postgres. A free Render instance sleeps after 15 minutes without traffic, so the next visit takes about a minute to wake it.
