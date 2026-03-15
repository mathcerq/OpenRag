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
      <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
        Aguardando
      </span>
    );
  }
  if (status === "running") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-700">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-spark" />
        Processando
      </span>
    );
  }
  if (status === "completed") {
    return (
      <span className="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700">
        Concluido
      </span>
    );
  }
  // failed
  return (
    <span className="inline-flex items-center rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700">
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
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
        {fetchError}
      </div>
    );
  }

  if (!task) {
    return (
      <div className="rounded-2xl border border-border bg-slate-50 p-4 text-sm text-muted">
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
    <div className="rounded-2xl border border-border bg-white p-4 shadow-soft">
      {/* Header */}
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-foreground">
          {isDone
            ? "Processamento concluido"
            : `Processando ${task.total_files} arquivo${task.total_files !== 1 ? "s" : ""}...`}
        </h3>
        <p className="mt-0.5 text-xs text-muted">
          {task.successful_files} indexado{task.successful_files !== 1 ? "s" : ""}
          {task.failed_files > 0 && `, ${task.failed_files} com erro`}
        </p>
      </div>

      {/* Progress bar */}
      <div className="mb-4 h-2 w-full overflow-hidden rounded-full bg-slate-200">
        <div
          className="h-2 rounded-full bg-gradient-to-r from-sky-500 to-cyan-400 transition-all duration-500"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Per-file list */}
      {fileEntries.length > 0 && (
        <ul className="divide-y divide-slate-100">
          {fileEntries.map(([filename, fileStatus]) => (
            <li key={filename} className="py-2">
              <div className="flex items-center justify-between gap-2">
                <span
                  className="flex-1 truncate text-sm text-foreground/80"
                  title={filename}
                >
                  {truncate(filename, 40)}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  {fileStatus.status === "completed" &&
                    fileStatus.result?.status === "unchanged" && (
                      <span className="text-xs font-medium text-amber-600">
                        (duplicado)
                      </span>
                    )}
                  <StatusBadge status={fileStatus.status} />
                </div>
              </div>
              {fileStatus.status === "failed" && fileStatus.error && (
                <p className="mt-1 text-xs text-rose-600">{fileStatus.error}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
