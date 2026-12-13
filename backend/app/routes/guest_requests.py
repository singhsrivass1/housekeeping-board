from fastapi import APIRouter

from app import domain
from app.db import SessionDep
from app.llm import LLMDep
from app.models import RequestStatus
from app.schemas import GuestRequestIn, GuestRequestOut, ResolveIn

router = APIRouter(prefix="/api/requests", tags=["guest requests"])


@router.post("", response_model=GuestRequestOut, status_code=201)
def submit(body: GuestRequestIn, session: SessionDep, llm: LLMDep):
    """Always 201 once saved, even if the AI failed: check status and review_reason."""
    guest_request = domain.submit_guest_request(session, body.text, body.room, llm)
    return domain.get_guest_request(session, guest_request.id)


@router.get("", response_model=list[GuestRequestOut])
def list_requests(session: SessionDep, status: RequestStatus | None = None):
    return domain.list_guest_requests(session, status)


@router.post("/{request_id}/resolve", response_model=GuestRequestOut)
def resolve(request_id: int, body: ResolveIn, session: SessionDep):
    domain.resolve_guest_request(session, request_id, body.room, body.items)
    return domain.get_guest_request(session, request_id)


@router.post("/{request_id}/dismiss", response_model=GuestRequestOut)
def dismiss(request_id: int, session: SessionDep):
    domain.dismiss_guest_request(session, request_id)
    return domain.get_guest_request(session, request_id)
