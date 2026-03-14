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

// ------------------------------------------------------------------
// Document & Collection management (Phase 3)
// ------------------------------------------------------------------

export interface DocumentInfo {
  document_id: string;
  filename: string;
  mimetype: string;
  collection: string | null;
  indexed_time: string;
  chunk_count: number;
}

export interface CollectionInfo {
  collection_id: string;
  name: string;
  created_at: number;
}

export async function listDocuments(): Promise<DocumentInfo[]> {
  const res = await fetch("/api/documents", {
    credentials: "include",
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

export async function deleteDocument(
  documentId: string
): Promise<{ document_id: string; deleted_chunks: number }> {
  const res = await fetch(`/api/documents/${documentId}`, {
    method: "DELETE",
    credentials: "include",
  });

  if (res.status === 404) {
    throw new Error("Documento nao encontrado.");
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

export async function moveDocument(
  documentId: string,
  collectionId: string | null
): Promise<void> {
  const res = await fetch(`/api/documents/${documentId}/collection`, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ collection_id: collectionId }),
  });

  if (res.status === 404) {
    throw new Error("Documento nao encontrado.");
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
}

export async function listCollections(): Promise<CollectionInfo[]> {
  const res = await fetch("/api/collections", {
    credentials: "include",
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

export async function createCollection(
  name: string
): Promise<CollectionInfo> {
  const res = await fetch("/api/collections", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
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

export async function deleteCollection(collectionId: string): Promise<void> {
  const res = await fetch(`/api/collections/${collectionId}`, {
    method: "DELETE",
    credentials: "include",
  });

  if (res.status === 404) {
    throw new Error("Colecao nao encontrada.");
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
}
