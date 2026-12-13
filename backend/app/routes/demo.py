from fastapi import APIRouter

from app import domain
from app.db import SessionDep
from app.schemas import RoomOut

router = APIRouter(prefix="/api/demo", tags=["demo"])


@router.post("/reset", response_model=list[RoomOut])
def reset(session: SessionDep):
    domain.reset_demo(session)
    return domain.list_rooms(session)
