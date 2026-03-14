"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/auth-context";
import { UploadDropzone } from "@/components/upload-dropzone";
import { TaskStatus } from "@/components/task-status";
import { UploadResult } from "@/lib/api";

interface SingleResult {
  id: string;
  filename: string;
  result: UploadResult;
}

interface ActiveTask {
  id: string;
  taskId: string;
}

interface UploadError {
  id: string;
  filename?: string;
  message: string;
  dismissAt: number;
}

let _counter = 0;
function nextId(): string {
  return String(++_counter);
}

function ResultStatusBadge({ status }: { status: UploadResult["status"] }) {
  if (status === "indexed") {
    return (
      <span className="inline-flex items-center rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-medium text-green-700">
        Indexado
      </span>
    );
  }
  if (status === "unchanged") {
    return (
      <span className="inline-flex items-center rounded-full bg-yellow-100 px-2.5 py-0.5 text-xs font-medium text-yellow-700">
        Duplicado
      </span>
    );
  }
  // empty
  return (
    <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-600">
      Sem conteudo
    </span>
  );
}

export default function UploadPage() {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  const [singleResults, setSingleResults] = useState<SingleResult[]>([]);
  const [activeTasks, setActiveTasks] = useState<ActiveTask[]>([]);
  const [errors, setErrors] = useState<UploadError[]>([]);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.replace("/login");
    }
  }, [isAuthenticated, isLoading, router]);

  // Auto-dismiss errors after 10 seconds
  useEffect(() => {
    if (errors.length === 0) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setErrors((prev) => prev.filter((e) => e.dismissAt > now));
    }, 1000);
    return () => clearInterval(timer);
  }, [errors.length]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-gray-500">Carregando...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  function handleUploadComplete(result: UploadResult, filename: string) {
    setSingleResults((prev) => [
      { id: nextId(), filename, result },
      ...prev,
    ]);
  }

  function handleBatchStarted(taskId: string) {
    setActiveTasks((prev) => [{ id: nextId(), taskId }, ...prev]);
  }

  function handleError(message: string, filename?: string) {
    setErrors((prev) => [
      {
        id: nextId(),
        filename,
        message,
        dismissAt: Date.now() + 10_000,
      },
      ...prev,
    ]);
  }

  function dismissError(id: string) {
    setErrors((prev) => prev.filter((e) => e.id !== id));
  }

  function handleTaskComplete(taskId: string) {
    // Keep task visible (for status review), but it stops polling itself
    // Optionally could remove after a delay — for now keep it shown
    void taskId;
  }

  const hasResults =
    singleResults.length > 0 || activeTasks.length > 0 || errors.length > 0;

  return (
    <main className="min-h-screen bg-gray-50 py-10">
      <div className="mx-auto max-w-3xl px-4">
        {/* Page header */}
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-gray-900">
            Upload de Documentos
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Envie PDFs, imagens ou arquivos de texto para indexacao
          </p>
        </div>

        {/* Drop zone */}
        <UploadDropzone
          onUploadComplete={handleUploadComplete}
          onBatchStarted={handleBatchStarted}
          onError={handleError}
        />

        {/* Results area */}
        {hasResults && (
          <div className="mt-8 space-y-4">
            {/* Error alerts */}
            {errors.map((err) => (
              <div
                key={err.id}
                role="alert"
                className="flex items-start justify-between rounded-lg border border-red-200 bg-red-50 p-4"
              >
                <div className="text-sm text-red-700">
                  {err.filename && (
                    <span className="font-medium">{err.filename}: </span>
                  )}
                  {err.message}
                </div>
                <button
                  onClick={() => dismissError(err.id)}
                  className="ml-4 shrink-0 text-red-400 hover:text-red-600"
                  aria-label="Fechar"
                >
                  <svg
                    className="h-4 w-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                </button>
              </div>
            ))}

            {/* Batch tasks */}
            {activeTasks.map((t) => (
              <TaskStatus
                key={t.id}
                taskId={t.taskId}
                onComplete={() => handleTaskComplete(t.taskId)}
              />
            ))}

            {/* Single file results */}
            {singleResults.length > 0 && (
              <div className="rounded-lg border border-gray-200 bg-white">
                <div className="border-b border-gray-100 px-4 py-3">
                  <h2 className="text-sm font-semibold text-gray-800">
                    Arquivos processados
                  </h2>
                </div>
                <ul className="divide-y divide-gray-100">
                  {singleResults.map((r) => (
                    <li
                      key={r.id}
                      className="flex items-center justify-between px-4 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p
                          className="truncate text-sm font-medium text-gray-700"
                          title={r.filename}
                        >
                          {r.filename}
                        </p>
                        <p className="mt-0.5 text-xs text-gray-400">
                          ID: {r.result.document_id}
                          {r.result.chunks != null &&
                            ` — ${r.result.chunks} trecho${r.result.chunks !== 1 ? "s" : ""}`}
                        </p>
                      </div>
                      <div className="ml-4 shrink-0">
                        <ResultStatusBadge status={r.result.status} />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
