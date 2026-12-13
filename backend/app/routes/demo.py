import os
import secrets
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException

from app import domain
from app.db import SessionDep
from app.schemas import RoomOut

router = APIRouter(prefix="/api/demo", tags=["demo"])


def require_demo_token(x_demo_token: Annotated[str | None, Header()] = None) -> None:
    """Only callers with the X-Demo-Token header may reset. Without DEMO_RESET_TOKEN set, there is no reset."""
    expected = os.environ.get("DEMO_RESET_TOKEN", "").strip()
    if not expected:
        raise HTTPException(status_code=404, detail="Not Found")  # looks like any unknown path
    # compare_digest takes the same time whatever the input, so the token can't be guessed by timing.
    if x_demo_token is None or not secrets.compare_digest(x_demo_token.encode(), expected.encode()):
        raise HTTPException(status_code=403, detail="Missing or wrong X-Demo-Token header.")


@router.post("/reset", response_model=list[RoomOut], dependencies=[Depends(require_demo_token)])
def reset(session: SessionDep):
    domain.reset_demo(session)
    return domain.list_rooms(session)
