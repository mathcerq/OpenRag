# Phase 2: Ingestao - Research

**Researched:** 2026-03-14
**Domain:** Document ingestion pipeline — FastAPI upload, docling-serve parsing/OCR, OpenAI embeddings, OpenSearch kNN indexing
**Confidence:** HIGH (reference implementation is authoritative; verified with official docs)

## Summary

Phase 2 builds a document ingestion pipeline on top of the Phase 1 foundation. The pipeline is: file upload via FastAPI -> stream to temp file -> call docling-serve HTTP API for parsing/OCR -> extract text chunks per page -> batch-generate embeddings via OpenAI -> index each chunk as a document in OpenSearch kNN index -> background task tracks status.

The reference implementation (`_reference/src/`) is a working, production-quality version of this exact pipeline. It uses docling-serve as a sidecar HTTP service (not the docling Python library directly), communicates with it via `httpx.AsyncClient`, and stores embeddings in OpenSearch using `opensearch-py[async]`. The reference does NOT use Langflow for the direct path — `DocumentFileProcessor.process_document_standard()` is the clean direct pipeline we should replicate.

The key architectural decision already made: docling-serve runs as a separate Docker container (sidecar), the FastAPI backend calls it over HTTP. This avoids loading docling's heavy ML models inside the backend process. Tasks (batch uploads) run as asyncio background tasks with a semaphore for concurrency control. Task state is stored in-memory (dict), not a database.

**Primary recommendation:** Copy the reference's `process_document_standard` pipeline directly. It is already clean, Langflow-free, and handles all the edge cases (deduplication by hash, token-batch splitting, per-chunk indexing, field mapping).

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| docling-serve | 1.14.3 (latest as of 2026-03-14) | PDF/image parsing and OCR as HTTP sidecar | Avoids loading heavy ML models in backend; reference uses this |
| opensearch-py[async] | >=3.0.0 | AsyncOpenSearch client for indexing and search | Already a dependency; official OpenSearch Python client |
| httpx | >=0.27.0 | Async HTTP client to call docling-serve | Already a dependency; reference uses it for docling calls |
| openai | >=1.0.0 | Generate text embeddings via API | Reference uses `AsyncOpenAI`; `text-embedding-3-small` produces 1536-dim vectors |
| tiktoken | latest | Count tokens to batch embedding requests below 8191 limit | Reference uses this to split large texts into safe batches |
| python-multipart | >=0.0.20 | FastAPI UploadFile support | Required by FastAPI for file upload endpoints |
| aiofiles | >=24.1.0 | Async file I/O for streaming uploads to disk | Reference streams UploadFile to temp file with 1MB chunks |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| hashlib (stdlib) | stdlib | SHA-256 hash of file content for deduplication | Compute before indexing; skip if already in OpenSearch |
| uuid (stdlib) | stdlib | Generate task IDs for background task tracking | Each upload batch gets a UUID task_id |
| asyncio (stdlib) | stdlib | Semaphore for concurrency control, background tasks | Limit concurrent docling/embedding calls |
| structlog | >=25.4.0 | Already present; use for all logging | Consistent logging across services |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| docling-serve (HTTP sidecar) | docling Python library directly | Direct library avoids network hop but loads 4+ GB ML models into backend process — not viable in this architecture |
| OpenAI embeddings | Local Ollama embeddings | OpenAI is simpler to configure; Ollama needs local model setup — scope creep for this phase |
| In-memory task store (dict) | Redis / DB-backed queue | In-memory is simple and matches reference; Redis adds complexity not needed yet |
| asyncio background tasks | Celery / ARQ | asyncio tasks are sufficient for single-process deployment; Celery is overkill |

**Installation (Python, using uv):**
```bash
uv add openai tiktoken aiofiles python-multipart
# opensearch-py[async] and httpx already in pyproject.toml
```

**docling-serve Docker (CPU variant for development):**
```yaml
# Add to docker-compose.yml
docling-serve:
  image: ghcr.io/docling-project/docling-serve-cpu:latest
  container_name: docling-serve
  ports:
    - "5001:5001"
  environment:
    - DOCLING_SERVE_ENABLE_UI=0
```

## Architecture Patterns

### Recommended Project Structure

```
src/
├── api/
│   ├── auth.py           # Phase 1 (exists)
│   ├── documents.py      # NEW: upload endpoints, index management
│   └── tasks.py          # NEW: task status endpoints
├── services/
│   ├── auth_service.py   # Phase 1 (exists)
│   ├── document_service.py  # NEW: process_upload_file, process_upload_context
│   └── task_service.py   # NEW: TaskService with background task runner
├── models/
│   ├── tasks.py          # NEW: UploadTask, FileTask dataclasses, TaskStatus enum
│   └── processors.py     # NEW: TaskProcessor, DocumentFileProcessor
├── utils/
│   ├── docling_client.py # NEW: convert_file(), convert_bytes() via httpx
│   ├── document_processing.py  # NEW: extract_relevant(), process_text_file()
│   ├── hash_utils.py     # NEW: hash_id() for SHA-256 deduplication
│   ├── embeddings.py     # NEW: get_embedding_dimensions(), index body builder
│   └── opensearch_utils.py  # NEW: wait_for_opensearch()
├── config/
│   └── settings.py       # EXTEND: add OPENAI_API_KEY, DOCLING_SERVE_URL, INDEX_BODY
└── main.py               # EXTEND: add init_index() on startup
```

### Pattern 1: Upload-to-Background-Task

**What:** Single file upload immediately processes synchronously (returns 201 with result). Batch uploads create an async background task and return a task_id immediately.
**When to use:** Single file for instant feedback; batch for multiple files.

```python
# Source: _reference/src/api/upload.py + _reference/src/services/document_service.py

# Single file — sync processing, stream to temp file, call pipeline
async def upload(file: UploadFile = File(...), ...):
    suffix = os.path.splitext(file.filename)[1] or ""
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp_path = tmp.name
        while chunk := await file.read(1 << 20):  # 1MB chunks
            tmp.write(chunk)
    try:
        result = await document_service.process_upload_file(file, tmp_path, ...)
        return JSONResponse(result, status_code=201)
    finally:
        os.unlink(tmp_path)

# Batch — return task_id immediately, process in background
async def upload_batch(files: list[UploadFile] = File(...), ...):
    # Write each file to temp, collect paths
    task_id = await task_service.create_upload_task(user_id, file_paths, ...)
    return JSONResponse({"task_id": task_id, "total_files": len(files)}, status_code=202)
```

### Pattern 2: Standard Document Processing Pipeline

**What:** The core pipeline: hash -> dedup check -> docling convert -> extract chunks -> embed -> index.
**When to use:** All file types except .txt/.md (which bypass docling).

```python
# Source: _reference/src/models/processors.py (process_document_standard)

async def process_document_standard(file_path, file_hash, owner_user_id, ...):
    # 1. Dedup check
    if await opensearch_client.exists(index=INDEX_NAME, id=file_hash):
        return {"status": "unchanged", "id": file_hash}

    # 2. Parse with docling-serve
    full_doc = await convert_file(file_path, httpx_client=clients.docling_http_client)
    slim_doc = extract_relevant(full_doc)  # returns {id, filename, mimetype, chunks}

    # 3. Split into token-safe batches (8000 token limit per batch)
    texts = [c["text"] for c in slim_doc["chunks"]]
    text_batches = chunk_texts_for_embeddings(texts, max_tokens=8000)

    # 4. Generate embeddings
    embeddings = []
    for batch in text_batches:
        resp = await openai_client.embeddings.create(model=EMBED_MODEL, input=batch)
        embeddings.extend([d.embedding for d in resp.data])

    # 5. Index each chunk
    for i, (chunk, vect) in enumerate(zip(slim_doc["chunks"], embeddings)):
        chunk_doc = {
            "document_id": file_hash,
            "filename": original_filename,
            "page": chunk["page"],
            "text": chunk["text"],
            "chunk_embedding": vect,
            "embedding_model": EMBED_MODEL,
            "indexed_time": datetime.now().isoformat(),
            "owner": owner_user_id,
        }
        await opensearch_client.index(
            index=INDEX_NAME, id=f"{file_hash}_{i}", body=chunk_doc
        )
    return {"status": "indexed", "id": file_hash}
```

### Pattern 3: Background Task Service

**What:** In-memory task store (dict), asyncio semaphore for concurrency, asyncio.gather for parallel file processing.
**When to use:** Batch uploads with multiple files.

```python
# Source: _reference/src/services/task_service.py

class TaskService:
    def __init__(self):
        self.task_store: dict[str, dict[str, UploadTask]] = {}  # user_id -> task_id -> task
        self._processing_semaphore = asyncio.Semaphore(MAX_WORKERS)  # e.g. 4

    async def create_upload_task(self, user_id, file_paths, processor) -> str:
        task_id = str(uuid.uuid4())
        upload_task = UploadTask(task_id=task_id, total_files=len(file_paths), ...)
        self.task_store.setdefault(user_id, {})[task_id] = upload_task
        background_task = asyncio.create_task(
            self._process_all(user_id, task_id, file_paths)
        )
        upload_task.background_task = background_task
        return task_id

    async def _process_all(self, user_id, task_id, file_paths):
        upload_task = self.task_store[user_id][task_id]
        async def process_one(path):
            async with self._processing_semaphore:
                file_task = upload_task.file_tasks[path]
                try:
                    await processor.process_item(upload_task, path, file_task)
                    file_task.status = TaskStatus.COMPLETED
                except Exception as e:
                    file_task.status = TaskStatus.FAILED
                    file_task.error = str(e)
        await asyncio.gather(*[process_one(p) for p in file_paths], return_exceptions=True)
        upload_task.status = TaskStatus.COMPLETED
```

### Pattern 4: docling-serve HTTP Client

**What:** Send file bytes to `POST /v1/convert/file` on docling-serve, receive JSON (DoclingDocument format).
**When to use:** Any PDF, image, DOCX, etc. (not plain text).

```python
# Source: _reference/src/utils/docling_client.py

DOCLING_SERVICE_URL = os.getenv("DOCLING_SERVE_URL", "http://docling-serve:5001")

async def convert_file(file_path: str, *, httpx_client: httpx.AsyncClient) -> dict:
    file_bytes = Path(file_path).read_bytes()
    response = await httpx_client.post(
        f"{DOCLING_SERVICE_URL}/v1/convert/file",
        files={"files": (Path(file_path).name, file_bytes)},
        data={"to_formats": "json", "do_ocr": "false"},  # set do_ocr=true for images
    )
    response.raise_for_status()
    resp_json = response.json()
    return resp_json["document"]["json_content"]  # DoclingDocument dict
```

### Pattern 5: OpenSearch kNN Index Mapping

**What:** Index with `index.knn: true` and `knn_vector` field for vector similarity search.
**When to use:** Index creation at startup (idempotent via `create(ignore=400)`).

```python
# Source: _reference/src/config/settings.py + _reference/src/utils/embeddings.py

INDEX_BODY = {
    "settings": {
        "index": {"knn": True},
        "number_of_shards": 1,
        "number_of_replicas": 0,
    },
    "mappings": {
        "properties": {
            "document_id": {"type": "keyword"},
            "filename": {"type": "keyword"},
            "mimetype": {"type": "keyword"},
            "page": {"type": "integer"},
            "text": {"type": "text"},
            "chunk_embedding": {
                "type": "knn_vector",
                "dimension": 1536,  # text-embedding-3-small
                "method": {
                    "name": "disk_ann",
                    "engine": "jvector",
                    "space_type": "l2",
                    "parameters": {"ef_construction": 100, "m": 16},
                },
            },
            "embedding_model": {"type": "keyword"},
            "indexed_time": {"type": "date"},
            "owner": {"type": "keyword"},
        }
    },
}

# Create index at startup (ignore 400 = already exists)
await opensearch_client.indices.create(index=INDEX_NAME, body=INDEX_BODY, ignore=400)
```

### Pattern 6: chunk_texts_for_embeddings — Token-Safe Batching

**What:** Split list of chunk texts into batches that won't exceed the 8191-token embedding API limit.
**When to use:** Always, before calling OpenAI embeddings API.

```python
# Source: _reference/src/services/document_service.py

def chunk_texts_for_embeddings(texts: list[str], max_tokens: int = 8000) -> list[list[str]]:
    """Batch texts respecting token limits. Uses tiktoken for accurate counts."""
    encoding = tiktoken.get_encoding("cl100k_base")
    batches, current_batch, current_tokens = [], [], 0
    for text in texts:
        token_count = len(encoding.encode(text))
        if token_count > max_tokens:
            if current_batch:
                batches.append(current_batch)
                current_batch, current_tokens = [], 0
            # Split oversized text into sub-chunks
            tokens = encoding.encode(text)
            for i in range(0, len(tokens), max_tokens):
                batches.append([encoding.decode(tokens[i:i + max_tokens])])
        elif current_tokens + token_count > max_tokens:
            batches.append(current_batch)
            current_batch, current_tokens = [text], token_count
        else:
            current_batch.append(text)
            current_tokens += token_count
    if current_batch:
        batches.append(current_batch)
    return batches
```

### Pattern 7: extract_relevant — DoclingDocument to Chunks

**What:** Parse the `doc_dict` returned by docling-serve into a flat list of page-grouped text chunks plus table chunks.
**When to use:** Always after getting docling response.

```python
# Source: _reference/src/utils/document_processing.py

def extract_relevant(doc_dict: dict) -> dict:
    """Returns {id, filename, mimetype, chunks: [{page, type, text}]}"""
    from collections import defaultdict
    origin = doc_dict.get("origin", {})
    page_texts = defaultdict(list)
    for txt in doc_dict.get("texts", []):
        prov = txt.get("prov", [])
        page_no = prov[0].get("page_no") if prov else None
        if page_no:
            page_texts[page_no].append(txt.get("text", "").strip())
    chunks = [
        {"page": p, "type": "text", "text": "\n".join(texts)}
        for p, texts in sorted(page_texts.items())
    ]
    # Tables also extracted and added as chunks
    return {
        "id": origin.get("binary_hash"),
        "filename": origin.get("filename"),
        "mimetype": origin.get("mimetype"),
        "chunks": chunks,
    }
```

### Anti-Patterns to Avoid

- **Do not pass UploadFile to background tasks:** FastAPI closes the file after response; read bytes first, write to temp file, pass the temp file path.
- **Do not load all file bytes into memory at once:** Stream in 1MB chunks when writing to temp file.
- **Do not use `delete=True` on NamedTemporaryFile on Windows (or in contexts where file must be reopened):** Use `delete=False` and clean up manually with `os.unlink` in a `finally` block.
- **Do not skip deduplication:** Always check by SHA-256 hash before calling docling-serve — expensive operation.
- **Do not index the entire document as one document:** Each page/table chunk gets its own indexed document (`{file_hash}_{i}`). Search requires chunk-level granularity.
- **Do not use `number_of_replicas: 1` for single-node OpenSearch:** Use `0` for local/dev — replicas can't be assigned on single-node.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| PDF text extraction | Custom PyMuPDF/pdfplumber code | docling-serve `/v1/convert/file` | docling handles scanned PDFs, tables, multi-column layout; reference is proven |
| OCR for images | pytesseract integration | docling-serve with `do_ocr=true` | docling-serve wraps easyocr/tesseract; no extra deps needed |
| Token counting | Character-based approximations | tiktoken | Accurate token counts prevent silent truncation at 8191 limit |
| File deduplication | Filename comparison | SHA-256 hash of file content | Same file uploaded twice with different names is caught; filename is not unique |
| Async HTTP calls | requests + threading | httpx.AsyncClient | Already a dependency; truly async, no thread pool overhead |
| Concurrent task limiting | Manual asyncio.Lock counting | asyncio.Semaphore | Built-in, correct, and already the reference pattern |
| Chunk ID generation | Random UUID per chunk | `{file_hash}_{i}` | Allows idempotent re-indexing; same chunk ID overwrites previous version |

**Key insight:** The reference implementation already solved all these problems correctly. The planner should direct tasks to replicate and adapt reference code, not reinvent it.

## Common Pitfalls

### Pitfall 1: UploadFile Closed Before Background Task Executes

**What goes wrong:** `await file.read()` inside a background task returns empty bytes or raises an error.
**Why it happens:** FastAPI (Starlette) closes `SpooledTemporaryFile` after the response is sent. Background tasks run after response.
**How to avoid:** In the endpoint handler, stream the file to a temp file on disk before returning. Pass the temp file path (str) to the background task, not the `UploadFile` object. Delete temp file in `finally` after task completes.
**Warning signs:** Background task produces 0-byte files or `ValueError: I/O operation on closed file`.

### Pitfall 2: docling-serve Not Ready at Startup

**What goes wrong:** First upload request fails with `DoclingServeError: Cannot connect to docling-serve`.
**Why it happens:** docling-serve loads large ML models on startup; takes 30-60+ seconds. Backend starts faster.
**How to avoid:** Add docling-serve health check to docker-compose (it exposes `/health` endpoint). Don't wait in app startup; handle connection errors gracefully and surface them to the user as 503. Use `DOCLING_SERVE_URL` env var; default to `http://docling-serve:5001` for Docker.
**Warning signs:** First upload after container start always fails; subsequent ones succeed.

### Pitfall 3: OpenSearch kNN Index Already Exists With Wrong Mapping

**What goes wrong:** `indices.create` fails if index exists; or index exists with different `dimension` value.
**Why it happens:** Dev environment has stale index from previous run with different embedding model.
**How to avoid:** Use `ignore=400` when calling `indices.create`. Never change `dimension` on existing index — must delete and recreate. For Phase 2, hardcode `text-embedding-3-small` with 1536 dimensions.
**Warning signs:** `illegal_argument_exception` on index or mapping calls.

### Pitfall 4: Embedding Token Limit Exceeded Silently

**What goes wrong:** OpenAI truncates input at 8191 tokens without error; embeddings for long pages are wrong.
**Why it happens:** Very long pages (dense technical docs) easily exceed 8191 tokens.
**How to avoid:** Always run `chunk_texts_for_embeddings` with `max_tokens=8000` before calling embeddings API. Use tiktoken for accurate counts, not character estimates.
**Warning signs:** Some documents indexed with lower quality search results; no errors logged.

### Pitfall 5: Task Status Lost on Backend Restart

**What goes wrong:** After backend restarts, all task status is gone; frontend can't poll for results.
**Why it happens:** TaskService stores tasks in-memory dict.
**How to avoid:** This is acceptable for Phase 2 (matches reference). Document this limitation. Users should see upload result before restart. Do not add DB persistence in this phase.
**Warning signs:** N/A — known limitation, not a bug.

### Pitfall 6: Single-Node OpenSearch Rejecting Replicas

**What goes wrong:** Index creation fails or stays `red` status because `number_of_replicas: 1` cannot be satisfied on single-node.
**Why it happens:** OpenSearch requires extra nodes to place replicas.
**How to avoid:** Use `number_of_replicas: 0` in `INDEX_BODY` for single-node Docker deployment.
**Warning signs:** Cluster health stays `red`; index creation hangs.

### Pitfall 7: Large Files Cause Memory Spikes

**What goes wrong:** Backend OOMKilled when processing large PDFs.
**Why it happens:** Loading entire file into memory for hash computation or docling upload.
**How to avoid:** Stream uploads to temp file in 1MB chunks. Compute hash by streaming the temp file (reference `hash_utils.py` does this). Only load full bytes when passing to docling-serve (unavoidable for HTTP file upload, but temp file is bounded by disk).
**Warning signs:** Memory usage spikes during uploads; container restarts under load.

## Code Examples

### Adding docling-serve to docker-compose.yml

```yaml
# Source: Reference docker-compose.yml + docling-serve docs
docling-serve:
  image: ghcr.io/docling-project/docling-serve-cpu:latest
  container_name: docling-serve
  ports:
    - "5001:5001"
  healthcheck:
    test: ["CMD-SHELL", "curl -sf http://localhost:5001/health || exit 1"]
    start_period: 120s   # model loading takes time
    interval: 15s
    timeout: 10s
    retries: 10
```

### Task Status API Response Shape

```json
{
  "task_id": "abc-123",
  "status": "running",
  "total_files": 3,
  "processed_files": 1,
  "successful_files": 1,
  "failed_files": 0,
  "created_at": 1741900000.0,
  "updated_at": 1741900010.0,
  "files": {
    "/tmp/upload_abc.pdf": {
      "status": "completed",
      "filename": "report.pdf",
      "result": {"status": "indexed", "id": "abc123def456"},
      "error": null
    }
  }
}
```

### Hash-based Deduplication

```python
# Source: _reference/src/utils/hash_utils.py
import hashlib, base64

def hash_id(file_path: str, length: int = 24) -> str:
    """SHA-256 of file content, URL-safe base64, truncated to 24 chars."""
    h = hashlib.sha256()
    with open(file_path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return base64.urlsafe_b64encode(h.digest()).rstrip(b"=").decode()[:length]
```

### OpenSearch AsyncOpenSearch Client Setup

```python
# Source: opensearch-py[async] official library
from opensearchpy import AsyncOpenSearch

client = AsyncOpenSearch(
    hosts=[{"host": OPENSEARCH_HOST, "port": OPENSEARCH_PORT}],
    http_auth=(OPENSEARCH_USERNAME, OPENSEARCH_PASSWORD) if OPENSEARCH_PASSWORD else None,
    use_ssl=False,    # DISABLE_SECURITY_PLUGIN=true in Docker
    verify_certs=False,
)
# Use as: await client.index(...), await client.search(...), await client.exists(...)
```

### Process Text Files (bypass docling)

```python
# Source: _reference/src/utils/document_processing.py
# .txt and .md files don't need docling — chunk by paragraphs directly
def process_text_file(file_path: str) -> dict:
    with open(file_path, encoding="utf-8", errors="replace") as f:
        content = f.read()
    # Split into ~1000 char chunks by paragraph
    chunks = []
    for para in content.split("\n\n"):
        if para.strip():
            chunks.append({"page": len(chunks) + 1, "type": "text", "text": para.strip()})
    return {"filename": os.path.basename(file_path), "mimetype": "text/plain", "chunks": chunks}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| docling Python library in-process | docling-serve HTTP sidecar | ~2024-2025 | Isolates heavy ML deps; backend stays lightweight |
| Single embedding per document | Per-chunk embeddings with page granularity | Standard RAG pattern | Better search recall; matches what user needs at search time |
| Manual chunk splitting | tiktoken-based token-aware batching | OpenAI API update | Prevents silent truncation at 8191 token limit |
| Synchronous file processing | asyncio background tasks with semaphore | FastAPI maturity | Non-blocking uploads; parallel processing |

**Deprecated/outdated:**
- `number_of_replicas: 1` in single-node: use `0` for dev/Docker.
- Langflow-based ingestion: we're NOT using it; `DISABLE_INGEST_WITH_LANGFLOW=true` equivalent is to just not integrate Langflow at all.

## Open Questions

1. **Embedding model configuration**
   - What we know: Reference uses `text-embedding-3-small` (1536 dims); OPENAI_API_KEY is already in docker-compose.
   - What's unclear: Should Phase 2 support configurable embedding models, or hardcode `text-embedding-3-small`?
   - Recommendation: Hardcode `text-embedding-3-small` in Phase 2. Configurability can be added later. Keeps the index schema simple.

2. **docling-serve OCR trigger for images**
   - What we know: Reference sets `do_ocr=true` only when `DOCLING_OCR_ENGINE` env var is set.
   - What's unclear: Should we always enable OCR for image files, or make it conditional?
   - Recommendation: Always enable OCR when the uploaded file is an image (check mimetype). PDFs with embedded text don't need OCR. Set `do_ocr=true` for image mimetypes (image/jpeg, image/png, image/tiff).

3. **File size limits**
   - What we know: Reference has no explicit file size limit in the upload endpoint.
   - What's unclear: Should we set a max upload size? FastAPI doesn't enforce one by default.
   - Recommendation: Add a configurable `MAX_FILE_SIZE_MB` env var (default 100MB). Validate in the endpoint before streaming to temp file.

4. **Task cleanup**
   - What we know: Reference runs periodic cleanup every 2 hours, removes tasks older than 1 hour.
   - What's unclear: Is periodic cleanup needed for Phase 2 or can we keep all tasks?
   - Recommendation: Implement simple cleanup: at task_status poll, if task is >1 hour old and completed, still return it. Don't implement the periodic scheduler in Phase 2 — keep it simple.

## Sources

### Primary (HIGH confidence)
- `_reference/src/models/processors.py` — `process_document_standard` pipeline (authoritative reference)
- `_reference/src/services/task_service.py` — TaskService with asyncio semaphore pattern
- `_reference/src/utils/docling_client.py` — docling-serve HTTP client implementation
- `_reference/src/utils/document_processing.py` — `extract_relevant()` DoclingDocument parser
- `_reference/src/utils/hash_utils.py` — SHA-256 hash for deduplication
- `_reference/src/utils/embeddings.py` — OpenSearch index body, kNN configuration
- `_reference/src/config/settings.py` — INDEX_BODY with disk_ann/jvector, KNN_EF_CONSTRUCTION=100, KNN_M=16

### Secondary (MEDIUM confidence)
- https://github.com/docling-project/docling-serve — docling-serve CPU image: `ghcr.io/docling-project/docling-serve-cpu`, port 5001, `/health` endpoint, version 1.14.3
- https://pypi.org/project/docling-serve/ — confirmed version 1.14.3 released 2026-03-05
- FastAPI docs discussion #10936 — UploadFile closure after response; confirmed pattern of reading to temp file before background task

### Tertiary (LOW confidence)
- docling-serve `/v1/convert/file` endpoint parameters (to_formats, do_ocr, files): inferred from reference code, not verified against official docling-serve OpenAPI spec. Cross-check at `http://localhost:5001/docs` after container starts.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — reference implementation is the ground truth; library versions verified via PyPI
- Architecture: HIGH — reference code is directly usable with minor adaptations (no Langflow)
- Pitfalls: HIGH — identified from reference code patterns, FastAPI official issue tracker, and known OpenSearch constraints
- docling-serve API parameters: MEDIUM — inferred from reference, not verified against live docling-serve OpenAPI; verify against `/docs` on first run

**Research date:** 2026-03-14
**Valid until:** 2026-04-14 (docling-serve moves fast; check for breaking API changes if >30 days)
