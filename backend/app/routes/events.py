from typing import Annotated

from fastapi import APIRouter, Body

from app import domain
from app.db import SessionDep
from app.schemas import EventIn, EventResult

router = APIRouter(prefix="/api/events", tags=["events"])


@router.post("", response_model=list[EventResult])
def post_events(body: Annotated[EventIn | list[EventIn], Body()], session: SessionDep):
    """Accepts one event or a list. Always returns a list: one result per event, in order."""
    events = body if isinstance(body, list) else [body]
    return [domain.ingest_event(session, event) for event in events]
