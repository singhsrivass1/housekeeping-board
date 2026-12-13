"""App creation, startup seeding and error handlers."""

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from sqlmodel import Session

from app import domain
from app.db import create_tables, engine
from app.routes import demo, events, guest_requests, rooms, staff, tasks

# The built frontend (`npm run build` in frontend/). Serving it here makes production one service.
FRONTEND_DIST = Path(__file__).resolve().parent.parent.parent / "frontend" / "dist"


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Runs once when the server starts.
    create_tables()
    with Session(engine) as session:
        domain.seed_if_empty(session)
    yield


app = FastAPI(title="Housekeeping API", lifespan=lifespan)


# Every error body has the same shape: {"detail": "<human readable message>"}.

@app.exception_handler(domain.DomainError)
async def handle_domain_error(request: Request, error: domain.DomainError):
    return JSONResponse(status_code=409, content={"detail": str(error)})


@app.exception_handler(domain.NotFoundError)
async def handle_not_found(request: Request, error: domain.NotFoundError):
    return JSONResponse(status_code=404, content={"detail": str(error)})


@app.exception_handler(domain.InvalidInputError)
async def handle_invalid_input(request: Request, error: domain.InvalidInputError):
    return JSONResponse(status_code=422, content={"detail": str(error)})


@app.exception_handler(RequestValidationError)
async def handle_validation_error(request: Request, error: RequestValidationError):
    # FastAPI's default detail is a list of dicts; flatten it into one readable string.
    messages = []
    for item in error.errors():
        location = ".".join(str(part) for part in item["loc"])
        messages.append(f"{location}: {item['msg']}")
    return JSONResponse(status_code=422, content={"detail": "; ".join(messages)})


app.include_router(rooms.router)
app.include_router(tasks.router)
app.include_router(events.router)
app.include_router(guest_requests.router)
app.include_router(staff.router)
app.include_router(demo.router)


# Cheap on purpose (no database, no AI), so an uptime pinger can call it often.
# HEAD is accepted because some pingers use it.
@app.api_route("/api/health", methods=["GET", "HEAD"])
def health():
    return {"status": "ok"}


# Registered last, so it only gets the paths that no API route above claimed.
@app.get("/{path:path}", include_in_schema=False)
def frontend(path: str):
    """Serve the built frontend: real files as they are, any other path as index.html."""
    if path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Not Found")  # an unknown API path stays a JSON 404
    dist = FRONTEND_DIST.resolve()
    if not (dist / "index.html").is_file():
        raise HTTPException(status_code=404, detail="The frontend isn't built. Run `npm run build` in frontend/.")
    file = (dist / path).resolve()
    if file.is_file() and file.is_relative_to(dist):  # e.g. /assets/index-abc123.js, never outside dist
        return FileResponse(file)
    return FileResponse(dist / "index.html")  # e.g. /review: a screen of the single-page app
