from fastapi import APIRouter

from app import domain
from app.db import SessionDep
from app.schemas import TaskOut

router = APIRouter(prefix="/api/tasks", tags=["tasks"])


@router.post("/{task_id}/complete", response_model=TaskOut)
def complete_task(task_id: int, session: SessionDep):
    return domain.complete_task(session, task_id)
