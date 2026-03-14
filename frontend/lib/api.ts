// Types

export interface UploadResult {
  status: "indexed" | "unchanged" | "empty";
  document_id: string;
  chunks?: number;
}

export interface BatchUploadResult {
  task_id: string;
  total_files: number;
}

export interface FileTaskStatus {
  status: "pending" | "running" | "completed" | "failed";
  filename: string;
  result: UploadResult | null;
  error: string | null;
}

export interface TaskStatusResponse {
  task_id: string;
  status: "pending" | "running" | "completed" | "failed";
  total_files: number;
  processed_files: number;
  successful_files: number;
  failed_files: number;
  created_at: number;
  updated_at: number;
  files: Record<string, FileTaskStatus>;
}

// API functions

export async function uploadFile(file: File): Promise<UploadResult> {
  const formData = new FormData();
  formData.append("file", file);

  const res = await fetch("/api/documents/upload", {
    method: "POST",
    credentials: "include",
    body: formData,
  });

  if (res.status === 503) {
    throw new Error(
      "Servico de processamento de documentos indisponivel. Tente novamente em alguns minutos."
    );
  }

  if (res.status === 413) {
    throw new Error("Arquivo excede o limite de tamanho permitido.");
  }

  if (!res.ok) {
    let detail = `Erro ${res.status}`;
    try {
      const json = await res.json();
      if (json.detail) detail = json.detail;
    } catch {
      // ignore parse error
    }
    throw new Error(detail);
  }

  return res.json();
}

export async function uploadBatch(files: File[]): Promise<BatchUploadResult> {
  const formData = new FormData();
  for (const file of files) {
    formData.append("files", file);
  }

  const res = await fetch("/api/documents/upload/batch", {
    method: "POST",
    credentials: "include",
    body: formData,
  });

  if (!res.ok) {
    let detail = `Erro ${res.status}`;
    try {
      const json = await res.json();
      if (json.detail) detail = json.detail;
    } catch {
      // ignore parse error
    }
    throw new Error(detail);
  }

  return res.json();
}

export async function getTaskStatus(
  taskId: string
): Promise<TaskStatusResponse> {
  const res = await fetch(`/api/tasks/${taskId}`, {
    credentials: "include",
  });

  if (res.status === 404) {
    throw new Error("Tarefa nao encontrada.");
  }

  if (!res.ok) {
    let detail = `Erro ${res.status}`;
    try {
      const json = await res.json();
      if (json.detail) detail = json.detail;
    } catch {
      // ignore parse error
    }
    throw new Error(detail);
  }

  return res.json();
}
