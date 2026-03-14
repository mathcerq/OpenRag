"""Task models for background upload processing."""

import asyncio
import time
from dataclasses import dataclass, field
from enum import Enum
from typing import Optional


class TaskStatus(str, Enum):
    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"


@dataclass
class FileTask:
    """Tracks the processing state of a single file within an UploadTask."""

    status: TaskStatus = TaskStatus.PENDING
    filename: str = ""
    original_filename: str = ""
    tmp_path: str = ""
    result: Optional[dict] = None
    error: Optional[str] = None


@dataclass
class UploadTask:
    """Tracks an asynchronous batch upload task with per-file progress."""

    task_id: str
    status: TaskStatus = TaskStatus.PENDING
    total_files: int = 0
    file_tasks: dict = field(default_factory=dict)  # key -> FileTask
    created_at: float = field(default_factory=time.time)
    updated_at: float = field(default_factory=time.time)
    background_task: Optional[asyncio.Task] = None

    @property
    def processed_files(self) -> int:
        """Count of files that have reached a terminal state (completed or failed)."""
        return sum(
            1 for ft in self.file_tasks.values()
            if ft.status in (TaskStatus.COMPLETED, TaskStatus.FAILED)
        )

    @property
    def successful_files(self) -> int:
        """Count of files that completed successfully."""
        return sum(
            1 for ft in self.file_tasks.values()
            if ft.status == TaskStatus.COMPLETED
        )

    @property
    def failed_files(self) -> int:
        """Count of files that failed."""
        return sum(
            1 for ft in self.file_tasks.values()
            if ft.status == TaskStatus.FAILED
        )

    def to_dict(self) -> dict:
        """Serialize task to response dict for the API."""
        files = {}
        for key, ft in self.file_tasks.items():
            files[key] = {
                "status": ft.status.value,
                "filename": ft.original_filename or ft.filename,
                "result": ft.result,
                "error": ft.error,
            }

        return {
            "task_id": self.task_id,
            "status": self.status.value,
            "total_files": self.total_files,
            "processed_files": self.processed_files,
            "successful_files": self.successful_files,
            "failed_files": self.failed_files,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
            "files": files,
        }
