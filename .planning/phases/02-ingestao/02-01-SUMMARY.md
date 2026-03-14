---
phase: 02-ingestao
plan: 01
subsystem: api
tags: [fastapi, opensearch, openai, docling, tiktoken, httpx, embeddings, knn, background-tasks, upload]

# Dependency graph
requires:
  - phase: 01-foundation
    provides: FastAPI app structure, JWT auth via httpOnly cookie, OpenSearch connection, settings/dependencies patterns

provides:
  - POST /api/documents/upload — synchronous single-file ingestion returning 201/200
  - POST /api/documents/upload/batch — async batch upload returning 202 with task_id
  - GET /api/tasks/{task_id} — per-file progress polling
  - GET /api/tasks/ — list user tasks
  - OpenSearch kNN index (openrag-documents) with 1536-dim chunk_embedding field
  - docling-serve Docker sidecar for PDF/image parsing and OCR
  - SHA-256 content-based deduplication
  - OpenAI text-embedding-3-small embeddings with tiktoken token-safe batching
  - In-memory background task tracking (TaskService with asyncio.Semaphore)

affects:
  - 02-busca (search phase needs the indexed chunk documents and field names)
  - 03-chat (RAG needs the same index and field schema)

# Tech tracking
tech-stack:
  added:
    - openai>=1.0.0 (AsyncOpenAI for embeddings)
    - tiktoken>=0.9.0 (token counting for safe batch splitting)
    - aiofiles>=24.1.0 (async file I/O)
    - python-multipart>=0.0.20 (FastAPI UploadFile support)
    - docling-serve-cpu Docker image (ghcr.io/docling-project/docling-serve-cpu:latest)
  patterns:
    - Singleton factories in dependencies.py (not FastAPI Depends) for shared clients
    - File upload streamed to NamedTemporaryFile in 1MB chunks before processing
    - SHA-256 hash as OpenSearch document ID for idempotent dedup
    - Per-chunk indexing: each page/table chunk indexed as separate document ({hash}_{i})
    - asyncio.Semaphore(MAX_WORKERS) for global concurrency control on batch tasks
    - Task state in-memory dict (user_id -> task_id -> UploadTask)

key-files:
  created:
    - src/utils/hash_utils.py
    - src/utils/embeddings.py
    - src/utils/docling_client.py
    - src/utils/document_processing.py
    - src/utils/__init__.py
    - src/models/__init__.py
    - src/models/tasks.py
    - src/services/document_service.py
    - src/services/task_service.py
    - src/api/documents.py
    - src/api/tasks.py
  modified:
    - pyproject.toml (added 4 dependencies)
    - docker-compose.yml (added docling-serve service, DOCLING_SERVE_URL/MAX_FILE_SIZE_MB to backend)
    - .env.example (added OPENAI_API_KEY, DOCLING_SERVE_URL, DOCLING_SERVE_PORT, MAX_FILE_SIZE_MB)
    - src/config/settings.py (added DOCLING_SERVE_URL, MAX_FILE_SIZE_MB, EMBED_MODEL, EMBED_DIMENSIONS, INDEX_NAME, MAX_WORKERS)
    - src/dependencies.py (added singleton factories for OpenSearch, OpenAI, httpx, TaskService, DocumentService)
    - src/main.py (added init_index at startup, included documents/tasks routers)

key-decisions:
  - "Singleton factories in dependencies.py as plain functions, not FastAPI Depends() — needed for background tasks that run outside request context"
  - "text-embedding-3-small hardcoded for v1 (1536 dims); configurable embedding models deferred to later phase"
  - "docling-serve NOT in backend depends_on — model loading takes 60-120s; handle unavailability as 503 at upload time"
  - "Image files (jpg/png/tiff/bmp/gif) always trigger do_ocr=true; PDFs default to false"
  - "Text files (.txt/.md) bypass docling entirely — paragraph-chunked directly"
  - "MAX_FILE_SIZE_MB validated during stream (1MB chunk loop) to avoid memory spike before writing to disk"
  - "Batch task status: FAILED only if ALL files failed; partial success = COMPLETED"
  - "In-memory task store accepted for Phase 2 (matches reference); persistence not in scope"

patterns-established:
  - "Pattern: stream UploadFile to temp file before any processing; never pass UploadFile to background tasks"
  - "Pattern: {file_hash}_{chunk_index} as OpenSearch doc ID enables idempotent re-indexing"
  - "Pattern: ignore=400 on indices.create for startup idempotency"
  - "Pattern: singleton dict (_opensearch_client, etc.) with lazy init in dependencies.py"

# Metrics
duration: 6min
completed: 2026-03-14
---

# Phase 2 Plan 01: Document Ingestion Pipeline Summary

**FastAPI upload endpoints + docling-serve sidecar + OpenAI embeddings + OpenSearch kNN indexing with SHA-256 dedup and asyncio background batch tasks**

## Performance

- **Duration:** ~6 min
- **Started:** 2026-03-14T14:38:51Z
- **Completed:** 2026-03-14T14:44:51Z
- **Tasks:** 2
- **Files modified:** 17

## Accomplishments

- Complete document ingestion pipeline: upload -> temp file -> hash dedup -> docling parse -> chunk -> embed -> index
- Single file upload (POST /api/documents/upload) processes synchronously, returns 201 indexed / 200 unchanged
- Batch upload (POST /api/documents/upload/batch) returns 202 immediately with task_id; progress polled via GET /api/tasks/{task_id}
- OpenSearch kNN index auto-created at startup with 1536-dim disk_ann/jvector mapping (idempotent)
- docling-serve CPU Docker sidecar with 120s start grace period for model loading
- SHA-256 content dedup prevents re-indexing same file uploaded twice with different names
- Text files (.txt/.md) bypass docling and chunk by paragraph; image files trigger OCR

## Task Commits

1. **Task 1: Infrastructure — deps, docker-compose, settings, OpenSearch index** - `429ef65` (feat)
2. **Task 2: Processing pipeline — docling client, document service, upload/task endpoints** - `0794482` (feat)

**Plan metadata:** (created below)

## Files Created/Modified

- `src/utils/hash_utils.py` - SHA-256 streaming hash for content-based deduplication
- `src/utils/embeddings.py` - INDEX_BODY definition + init_index() for startup
- `src/utils/docling_client.py` - Async HTTP client for docling-serve /v1/convert/file
- `src/utils/document_processing.py` - extract_relevant(), process_text_file(), chunk_texts_for_embeddings(), is_text_file(), is_image_file()
- `src/models/tasks.py` - TaskStatus enum, FileTask and UploadTask dataclasses with to_dict()
- `src/services/document_service.py` - DocumentService.process_upload_file() full pipeline
- `src/services/task_service.py` - TaskService with semaphore concurrency, in-memory store
- `src/api/documents.py` - POST /api/documents/upload and POST /api/documents/upload/batch
- `src/api/tasks.py` - GET /api/tasks/{task_id} and GET /api/tasks/
- `src/dependencies.py` - Singleton factories: get_opensearch_client(), get_openai_client(), get_docling_http_client(), get_task_service(), get_document_service()
- `src/main.py` - Startup init_index call, include documents/tasks routers
- `src/config/settings.py` - DOCLING_SERVE_URL, MAX_FILE_SIZE_MB, EMBED_MODEL, EMBED_DIMENSIONS, INDEX_NAME, MAX_WORKERS
- `docker-compose.yml` - docling-serve service with healthcheck, backend env vars
- `pyproject.toml` - openai, tiktoken, aiofiles, python-multipart dependencies

## Decisions Made

- Singleton factories in `dependencies.py` as plain functions (not FastAPI `Depends()`) so background tasks outside request context can access shared clients.
- `text-embedding-3-small` hardcoded at 1536 dimensions for v1; configurable models deferred.
- `docling-serve` is NOT in `openrag-backend.depends_on` — it can take 60-120s to load ML models; unavailability surfaced as 503 at upload time with a helpful message.
- Image files (jpg/jpeg/png/tiff/bmp/gif) always pass `do_ocr=true`; PDFs default to `false`.
- Batch task marked `COMPLETED` even if some files fail (partial success); only all-fail case sets `FAILED`.
- In-memory task store is intentional — accepted limitation for Phase 2 (no persistence needed yet).

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

**Environment variables required before first document upload:**

1. Add `OPENAI_API_KEY=sk-your-key-here` to your `.env` file.
2. Ensure `DOCLING_SERVE_URL=http://docling-serve:5001` is set (default for Docker Compose).
3. On first `docker-compose up`, docling-serve takes 60-120 seconds to load ML models. First upload may return 503 — retry after a moment.

## Next Phase Readiness

- Index schema is fixed: `openrag-documents` index with `chunk_embedding` (1536-dim), `document_id`, `filename`, `mimetype`, `page`, `text`, `owner`, `indexed_time`, `embedding_model`
- Phase 2 Plan 02 (search) can immediately query the same index using kNN vector search on `chunk_embedding`
- All auth patterns from Phase 1 are preserved — upload endpoints require valid auth cookie
- Known limitation: task status lost on backend restart (in-memory store); acceptable for Phase 2

---
*Phase: 02-ingestao*
*Completed: 2026-03-14*
