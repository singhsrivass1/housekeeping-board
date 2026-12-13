from fastapi import APIRouter

from app import domain

router = APIRouter(prefix="/api/staff", tags=["staff"])


@router.get("", response_model=list[str])
def list_staff():
    return domain.list_staff()
