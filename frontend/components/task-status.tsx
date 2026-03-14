"use client";

import { useEffect, useState } from "react";
import { getTaskStatus, TaskStatusResponse } from "@/lib/api";

interface TaskStatusProps {
  taskId: string;
  onComplete: () => void;
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return text.slice(0, max - 3) + "...";
}

function StatusBadge({
  status,
}: {
  status: "pending" | "running" | "completed" | "failed";
}) {
  if (status === "pending") {
    return (
      <span className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">
        Aguardando
      </span>
    );
  }
  if (status === "running") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-700">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-blue-600" />
        Processando
      </span>
    );
  }
  if (status === "completed") {
    return (
      <span className="inline-flex items-center rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">
        Concluido
      </span>
    );
  }
  // failed
  return (
    <span className="inline-flex items-center rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
      Erro
    </span>
  );
}

export function TaskStatus({ taskId, onComplete }: TaskStatusProps) {
  const [task, setTask] = useState<TaskStatusResponse | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  useEffect(() => {
    let stopped = false;

    async function poll() {
      try {
        const data = await getTaskStatus(taskId);
        if (stopped) return;
        setTask(data);
        setFetchError(null);

        if (data.status === "completed" || data.status === "failed") {
          onComplete();
          return; // stop polling
        }

        // Schedule next poll
        setTimeout(poll, 2000);
      } catch (err: unknown) {
        if (stopped) return;
        setFetchError(
          err instanceof Error ? err.message : "Erro ao buscar status da tarefa"
        );
        // Retry on error after 2s
        setTimeout(poll, 2000);
      }
    }

    poll();

    return () => {
      stopped = true;
    };
  }, [taskId, onComplete]);

  if (fetchError && !task) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        {fetchError}
      </div>
    );
  }

  if (!task) {
    return (
      <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm text-gray-500">
        Carregando status...
      </div>
    );
  }

  const isDone = task.status === "completed" || task.status === "failed";
  const progressPercent =
    task.total_files > 0
      ? Math.round((task.processed_files / task.total_files) * 100)
      : 0;

  const fileEntries = Object.entries(task.files);

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      {/* Header */}
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-gray-800">
          {isDone
            ? "Processamento concluido"
            : `Processando ${task.total_files} arquivo${task.total_files !== 1 ? "s" : ""}...`}
        </h3>
        <p className="mt-0.5 text-xs text-gray-500">
          {task.successful_files} indexado{task.successful_files !== 1 ? "s" : ""}
          {task.failed_files > 0 && `, ${task.failed_files} com erro`}
        </p>
      </div>

      {/* Progress bar */}
      <div className="mb-4 h-2 w-full overflow-hidden rounded-full bg-gray-200">
        <div
          className="h-2 rounded-full bg-blue-600 transition-all duration-500"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Per-file list */}
      {fileEntries.length > 0 && (
        <ul className="divide-y divide-gray-100">
          {fileEntries.map(([filename, fileStatus]) => (
            <li key={filename} className="py-2">
              <div className="flex items-center justify-between gap-2">
                <span
                  className="flex-1 truncate text-sm text-gray-700"
                  title={filename}
                >
                  {truncate(filename, 40)}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  {fileStatus.status === "completed" &&
                    fileStatus.result?.status === "unchanged" && (
                      <span className="text-xs font-medium text-yellow-600">
                        (duplicado)
                      </span>
                    )}
                  <StatusBadge status={fileStatus.status} />
                </div>
              </div>
              {fileStatus.status === "failed" && fileStatus.error && (
                <p className="mt-1 text-xs text-red-600">{fileStatus.error}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
