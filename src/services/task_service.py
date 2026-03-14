"""Background task service for batch document upload processing."""

import asyncio
import os
import time
import uuid

import structlog

from config.settings import MAX_WORKERS
from models.tasks import FileTask, TaskStatus, UploadTask

logger = structlog.get_logger()


class TaskService:
    """
    Manages asynchronous batch upload tasks.

    Task state is stored in-memory (user_id -> task_id -> UploadTask).
    A global semaphore limits concurrent file processing across all tasks.
    """

    def __init__(self) -> None:
        self.task_store: dict[str, dict[str, UploadTask]] = {}
        self._semaphore = asyncio.Semaphore(MAX_WORKERS)

    async def create_upload_task(
        self,
        user_id: str,
        file_infos: list[dict],
        document_service,
    ) -> str:
        """
        Create a new batch upload task and start background processing.

        Args:
            user_id: The authenticated user's ID.
            file_infos: List of {"tmp_path": str, "original_filename": str}.
            document_service: DocumentService singleton for processing.

        Returns:
            task_id (UUID string) for status polling.
        """
        task_id = str(uuid.uuid4())

        file_tasks = {}
        for info in file_infos:
            key = info["tmp_path"]
            file_tasks[key] = FileTask(
                filename=os.path.basename(info["tmp_path"]),
                original_filename=info["original_filename"],
                tmp_path=info["tmp_path"],
            )

        upload_task = UploadTask(
            task_id=task_id,
            status=TaskStatus.PENDING,
            total_files=len(file_infos),
            file_tasks=file_tasks,
        )

        if user_id not in self.task_store:
            self.task_store[user_id] = {}
        self.task_store[user_id][task_id] = upload_task

        bg_task = asyncio.create_task(
            self._process_all(user_id, task_id, document_service)
        )
        upload_task.background_task = bg_task

        logger.info(
            "Batch upload task created",
            task_id=task_id,
            user_id=user_id,
            total_files=len(file_infos),
        )
        return task_id

    async def _process_all(
        self,
        user_id: str,
        task_id: str,
        document_service,
    ) -> None:
        """Background coroutine: process all files with concurrency control."""
        upload_task = self.task_store[user_id][task_id]
        upload_task.status = TaskStatus.RUNNING
        upload_task.updated_at = time.time()

        async def process_one(file_task: FileTask) -> None:
            async with self._semaphore:
                file_task.status = TaskStatus.RUNNING
                try:
                    result = await document_service.process_upload_file(
                        original_filename=file_task.original_filename,
                        tmp_path=file_task.tmp_path,
                        owner_user_id=user_id,
                    )
                    file_task.status = TaskStatus.COMPLETED
                    file_task.result = result
                    logger.info(
                        "Batch file processed",
                        task_id=task_id,
                        filename=file_task.original_filename,
                        result_status=result.get("status"),
                    )
                except Exception as exc:
                    file_task.status = TaskStatus.FAILED
                    file_task.error = str(exc)
                    logger.error(
                        "Batch file failed",
                        task_id=task_id,
                        filename=file_task.original_filename,
                        error=str(exc),
                    )
                finally:
                    # Clean up temp file
                    try:
                        if file_task.tmp_path and os.path.exists(file_task.tmp_path):
                            os.unlink(file_task.tmp_path)
                    except OSError:
                        pass
                    upload_task.updated_at = time.time()

        coroutines = [process_one(ft) for ft in upload_task.file_tasks.values()]
        await asyncio.gather(*coroutines, return_exceptions=True)

        # Mark overall task as completed (even if some files failed)
        all_failed = all(
            ft.status == TaskStatus.FAILED for ft in upload_task.file_tasks.values()
        )
        upload_task.status = TaskStatus.FAILED if all_failed else TaskStatus.COMPLETED
        upload_task.updated_at = time.time()

        logger.info(
            "Batch upload task complete",
            task_id=task_id,
            successful=upload_task.successful_files,
            failed=upload_task.failed_files,
        )

    def get_task(self, user_id: str, task_id: str) -> UploadTask | None:
        """Return an UploadTask for the given user and task ID, or None."""
        return self.task_store.get(user_id, {}).get(task_id)

    def get_tasks(self, user_id: str) -> list[UploadTask]:
        """Return all tasks for the given user, newest first."""
        user_tasks = self.task_store.get(user_id, {})
        tasks = list(user_tasks.values())
        tasks.sort(key=lambda t: t.created_at, reverse=True)
        return tasks
