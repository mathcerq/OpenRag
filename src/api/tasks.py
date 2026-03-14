"""Task status endpoints for background upload tracking."""

import structlog
from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse

from dependencies import get_current_user, get_task_service

logger = structlog.get_logger()

router = APIRouter(prefix="/api/tasks", tags=["tasks"])


@router.get("/{task_id}")
async def get_task_status(
    task_id: str,
    current_user: dict = Depends(get_current_user),
):
    """
    Return the status of a specific upload task owned by the current user.

    Returns per-file progress (pending/running/completed/failed) and counts.
    """
    task_service = get_task_service()
    task = task_service.get_task(current_user["id"], task_id)
    if task is None:
        return JSONResponse(status_code=404, content={"detail": "Task not found"})

    logger.info(
        "Task status requested",
        task_id=task_id,
        user_id=current_user["id"],
        status=task.status.value,
    )
    return JSONResponse(status_code=200, content=task.to_dict())


@router.get("/")
async def list_tasks(
    current_user: dict = Depends(get_current_user),
):
    """
    List all upload tasks for the current user, newest first.
    """
    task_service = get_task_service()
    tasks = task_service.get_tasks(current_user["id"])
    return JSONResponse(
        status_code=200,
        content=[t.to_dict() for t in tasks],
    )
