from fastapi import APIRouter

from app import domain
from app.db import SessionDep
from app.schemas import AssignIn, RoomOut

router = APIRouter(prefix="/api/rooms", tags=["rooms"])


@router.get("", response_model=list[RoomOut])
def list_rooms(session: SessionDep):
    return domain.list_rooms(session)


@router.get("/{number}", response_model=RoomOut)
def get_room(number: str, session: SessionDep):
    return domain.get_room(session, number)


@router.post("/{number}/checkout", response_model=RoomOut)
def check_out(number: str, session: SessionDep):
    domain.check_out(session, number)
    return domain.get_room(session, number)


@router.post("/{number}/checkin", response_model=RoomOut)
def check_in(number: str, session: SessionDep):
    domain.check_in(session, number)
    return domain.get_room(session, number)


@router.post("/{number}/assign", response_model=RoomOut)
def assign(number: str, body: AssignIn, session: SessionDep):
    domain.assign_cleaner(session, number, body.name)
    return domain.get_room(session, number)
