"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/auth-context";
import { UploadDropzone } from "@/components/upload-dropzone";
import { TaskStatus } from "@/components/task-status";
import UploadProgress from "@/components/upload-progress";
import { UploadResult } from "@/lib/api";

interface ActiveUpload {
  id: string;
  filename: string;
  isComplete: boolean;
  isError: boolean;
  result?: UploadResult;
  errorMessage?: string;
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

export default function UploadPage() {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  const [activeUploads, setActiveUploads] = useState<ActiveUpload[]>([]);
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

  if (!isAuthenticated) return null;

  function handleUploadStart(filename: string) {
    const id = nextId();
    setActiveUploads((prev) => [
      { id, filename, isComplete: false, isError: false },
      ...prev,
    ]);
    return id;
  }

  function handleUploadComplete(result: UploadResult, filename: string) {
    setActiveUploads((prev) => {
      const idx = prev.findIndex((u) => u.filename === filename && !u.isComplete && !u.isError);
      if (idx >= 0) {
        const updated = [...prev];
        updated[idx] = { ...updated[idx], isComplete: true, result };
        return updated;
      }
      // Fallback: add as complete
      return [{ id: nextId(), filename, isComplete: true, isError: false, result }, ...prev];
    });
  }

  function handleBatchStarted(taskId: string) {
    setActiveTasks((prev) => [{ id: nextId(), taskId }, ...prev]);
  }

  function handleError(message: string, filename?: string) {
    // Mark active upload as error if it matches
    if (filename) {
      setActiveUploads((prev) => {
        const idx = prev.findIndex((u) => u.filename === filename && !u.isComplete && !u.isError);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = { ...updated[idx], isError: true, errorMessage: message };
          return updated;
        }
        return prev;
      });
    }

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
    void taskId;
  }

  function resultMessage(upload: ActiveUpload): string {
    if (!upload.result) return "";
    const r = upload.result;
    if (r.status === "unchanged") return "Documento ja estava indexado (duplicado).";
    if (r.status === "empty") return "Nenhum conteudo extraido do documento.";
    const parts = [`${r.chunks ?? 0} trechos indexados`];
    if ((r as UploadResult & { images?: number }).images) {
      parts.push(`${(r as UploadResult & { images?: number }).images} imagens extraidas`);
    }
    return parts.join(", ") + ".";
  }

  const hasContent = activeUploads.length > 0 || activeTasks.length > 0 || errors.length > 0;

  return (
    <div className="px-6 py-6">
      <div className="mx-auto max-w-3xl">
        {/* Page header */}
        <div className="mb-8">
          <h1 className="text-xl font-bold text-gray-900">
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
          onUploadStart={handleUploadStart}
        />

        {/* Results area */}
        {hasContent && (
          <div className="mt-8 space-y-4">
            {/* Error alerts (for non-upload errors) */}
            {errors.filter((e) => !e.filename).map((err) => (
              <div
                key={err.id}
                role="alert"
                className="flex items-start justify-between rounded-lg border border-red-200 bg-red-50 p-4"
              >
                <div className="text-sm text-red-700">{err.message}</div>
                <button
                  onClick={() => dismissError(err.id)}
                  className="ml-4 shrink-0 text-red-400 hover:text-red-600"
                  aria-label="Fechar"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            ))}

            {/* Upload progress cards */}
            {activeUploads.map((upload) => (
              <UploadProgress
                key={upload.id}
                filename={upload.filename}
                isActive={!upload.isComplete && !upload.isError}
                isComplete={upload.isComplete}
                isError={upload.isError}
                errorMessage={upload.errorMessage}
                resultMessage={upload.isComplete ? resultMessage(upload) : undefined}
              />
            ))}

            {/* Batch tasks */}
            {activeTasks.map((t) => (
              <TaskStatus
                key={t.id}
                taskId={t.taskId}
                onComplete={() => handleTaskComplete(t.taskId)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
