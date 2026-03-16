// Types

export interface DashboardStats {
  total_documents: number;
  total_chunks: number;
  total_collections: number;
  total_providers: number;
  mimetypes: Record<string, number>;
  recent_documents: { document_id: string; filename: string; indexed_time: string; mimetype: string }[];
}

export async function getStats(): Promise<DashboardStats> {
  const res = await fetch("/api/stats", { credentials: "include" });
  if (!res.ok) throw new Error(`Erro ${res.status}`);
  return res.json();
}

export interface UploadResult {
  status: "indexed" | "unchanged" | "empty";
  document_id: string;
  chunks?: number;
  images?: number;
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
  image_count: number;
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

export interface DocumentChunk {
  chunk_id: string;
  page: number;
  text: string;
  filename: string;
  mimetype: string;
  collection: string | null;
  indexed_time: string;
}

export async function getDocumentChunks(
  documentId: string
): Promise<DocumentChunk[]> {
  const res = await fetch(`/api/documents/${documentId}/chunks`, {
    credentials: "include",
  });
  if (res.status === 404) throw new Error("Documento nao encontrado.");
  if (!res.ok) {
    let detail = `Erro ${res.status}`;
    try {
      const json = await res.json();
      if (json.detail) detail = json.detail;
    } catch {}
    throw new Error(detail);
  }
  return res.json();
}

export async function updateChunkText(
  chunkId: string,
  text: string
): Promise<{ chunk_id: string; updated: boolean }> {
  return apiFetch(`/api/documents/chunks/${chunkId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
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

// ------------------------------------------------------------------
// Images
// ------------------------------------------------------------------

export interface DocumentImage {
  page: number | null;
  text: string;
  image_path: string;
  filename: string;
  indexed_time: string;
}

export async function deleteImage(
  documentId: string,
  filename: string
): Promise<{ deleted: number }> {
  const res = await fetch(`/api/images/${documentId}/${filename}`, {
    method: "DELETE",
    credentials: "include",
  });
  if (!res.ok) {
    let detail = `Erro ${res.status}`;
    try {
      const json = await res.json();
      if (json.detail) detail = json.detail;
    } catch {}
    throw new Error(detail);
  }
  return res.json();
}

export async function getDocumentImages(
  documentId: string
): Promise<DocumentImage[]> {
  const res = await fetch(`/api/images/${documentId}`, {
    credentials: "include",
  });
  if (res.status === 404) return [];
  if (!res.ok) {
    let detail = `Erro ${res.status}`;
    try {
      const json = await res.json();
      if (json.detail) detail = json.detail;
    } catch {}
    throw new Error(detail);
  }
  return res.json();
}

// ------------------------------------------------------------------
// Graph / Entities
// ------------------------------------------------------------------

export function getDocumentEntities(documentId: string): Promise<EntityInfo[]> {
  return apiFetch(`/api/documents/${documentId}/entities`);
}

export function getRelatedDocuments(documentId: string): Promise<DocumentInfo[]> {
  return apiFetch(`/api/documents/${documentId}/related`);
}

export function reindexEntities(): Promise<{ processed: number; total: number }> {
  return apiFetch("/api/documents/graph/reindex", { method: "POST" });
}

export interface GraphNode {
  id: string;
  label: string;
  group: string;
  collection?: string | null;
  document_id?: string;
  full_filename?: string;
}

export interface GraphLink {
  source: string;
  target: string;
  relationship?: string;
}

export interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
}

export function getKnowledgeGraph(collection?: string | null): Promise<GraphData> {
  const params = collection ? `?collection=${encodeURIComponent(collection)}` : "";
  return apiFetch(`/api/documents/graph/data${params}`);
}

// ------------------------------------------------------------------
// Search & AI (Phase 4)
// ------------------------------------------------------------------

export interface EntityInfo {
  name: string;
  type: string;
  normalized: string;
}

export interface SearchResult {
  document_id: string;
  filename: string;
  mimetype: string;
  page: number;
  text: string;
  collection: string | null;
  indexed_time: string;
  score: number;
  chunk_type?: string;
  image_path?: string;
  entities?: EntityInfo[];
  graph_expanded?: boolean;
}

export interface SearchRequest {
  query: string;
  k?: number;
  collection?: string | null;
  mimetype?: string | null;
  date_from?: string | null;
  date_to?: string | null;
}

export async function searchDocuments(
  req: SearchRequest
): Promise<SearchResult[]> {
  const res = await fetch("/api/search", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(req),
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

// ------------------------------------------------------------------
// Settings — LLM Providers & Service Mappings
// ------------------------------------------------------------------

export interface LLMProvider {
  provider_id: string;
  name: string;
  provider_type: string;
  api_key: string; // masked
  default_model: string;
  created_at: string;
}

export interface ServiceMappingEntry {
  service: string;
  service_label: string;
  provider: { provider_id: string; name: string; provider_type: string } | null;
  model: string;
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { credentials: "include", ...init });
  if (!res.ok) {
    let detail = `Erro ${res.status}`;
    try {
      const json = await res.json();
      if (json.detail) detail = json.detail;
    } catch {}
    throw new Error(detail);
  }
  return res.json();
}

export function listProviders(): Promise<LLMProvider[]> {
  return apiFetch("/api/settings/providers");
}

export function createProvider(data: {
  name: string;
  provider_type: string;
  api_key: string;
  default_model: string;
}): Promise<LLMProvider> {
  return apiFetch("/api/settings/providers", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}

export function updateProvider(
  providerId: string,
  data: Partial<{ name: string; provider_type: string; api_key: string; default_model: string }>
): Promise<LLMProvider> {
  return apiFetch(`/api/settings/providers/${providerId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}

export function deleteProvider(providerId: string): Promise<void> {
  return apiFetch(`/api/settings/providers/${providerId}`, { method: "DELETE" });
}

export function getMappings(): Promise<ServiceMappingEntry[]> {
  return apiFetch("/api/settings/mappings");
}

export function setMapping(data: {
  service: string;
  provider_id: string | null;
  model: string;
}): Promise<ServiceMappingEntry[]> {
  return apiFetch("/api/settings/mappings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}

export function getProviderTypes(): Promise<Record<string, string>> {
  return apiFetch("/api/settings/provider-types");
}

// -- Image Filters -----------------------------------------------------------

export interface ImageFilter {
  key: string;
  label: string;
  enabled: boolean;
}

export function getImageFilters(): Promise<ImageFilter[]> {
  return apiFetch("/api/settings/image-filters");
}

export function setImageFilters(
  filters: Record<string, boolean>
): Promise<ImageFilter[]> {
  return apiFetch("/api/settings/image-filters", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filters }),
  });
}

// ------------------------------------------------------------------
// Search & AI (Phase 4)
// ------------------------------------------------------------------

export interface AskSource {
  document_id: string;
  filename: string;
  page: number | null;
  chunk_type: string | null;
  image_path: string | null;
  text: string;
  graph_expanded?: boolean;
  entities?: EntityInfo[];
}

export async function askQuestion(
  question: string,
  onChunk: (text: string) => void,
  collection?: string | null,
  onSources?: (sources: AskSource[]) => void,
): Promise<void> {
  const res = await fetch("/api/ask", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, collection: collection ?? null }),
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

  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split("\n");
    buffer = parts.pop() || "";
    for (let i = 0; i < parts.length; i++) {
      const line = parts[i];
      if (line.startsWith("event: sources")) {
        // Next line with "data:" has the sources JSON
        const nextLine = parts[i + 1];
        if (nextLine?.startsWith("data: ")) {
          try {
            const sources = JSON.parse(nextLine.slice(6));
            onSources?.(sources);
          } catch { /* ignore */ }
          i++; // skip data line
        }
      } else if (line.startsWith("data: ")) {
        const data = line.slice(6);
        if (data && data !== "[DONE]") onChunk(data);
      }
    }
  }
  if (buffer.startsWith("data: ")) {
    const data = buffer.slice(6);
    if (data && data !== "[DONE]") onChunk(data);
  }
}
