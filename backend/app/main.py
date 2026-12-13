"""App creation, startup seeding and error handlers."""

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlmodel import Session

from app import domain
from app.db import create_tables, engine
from app.routes import demo, events, guest_requests, rooms, tasks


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
app.include_router(demo.router)


@app.get("/api/health")
def health():
    return {"status": "ok"}
