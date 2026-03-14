# Phase 4: Busca e AI - Research

**Researched:** 2026-03-14
**Domain:** Semantic search (OpenSearch kNN), full-text search with highlights, RAG via OpenAI Chat Completions, streaming responses, frontend search UI
**Confidence:** HIGH (core patterns verified against official docs and working code examples)

---

## Summary

Phase 4 adds three distinct capabilities on top of the existing OpenSearch index: (1) semantic/full-text search with snippet highlighting, (2) natural-language Q&A powered by GPT using retrieved chunks as context, and (3) client-side filtering by document type, upload date, and collection.

The stack is already 90% in place. OpenSearch 2.19 with a kNN index is running; the `text-embedding-3-small` embedder and `AsyncOpenAI` client exist as singletons; the `collection` and `indexed_time` keyword fields are already mapped. The work for this phase is purely additive: new FastAPI endpoints (`POST /api/search`, `POST /api/ask`) plus a new `/search` page in Next.js.

**Primary recommendation:** Use the kNN `filter` clause (efficient post-filter inside the knn query) to scope results by `owner` and optionally by `collection`/`mimetype`/`indexed_time`. Use OpenSearch's `highlight` feature to return text fragments. For GPT Q&A, inject the top-N chunk texts into the user message and stream the response via FastAPI `StreamingResponse` + SSE. Do not introduce LangChain, LlamaIndex, or any orchestration framework — the codebase uses plain `AsyncOpenAI` and plain `AsyncOpenSearch`.

---

## Standard Stack

### Core (already in project)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `opensearch-py[async]` | >=3.0.0 | kNN vector search + highlight + filter | Already installed, official async client |
| `openai` | >=1.0.0 | Embeddings + Chat Completions | Already installed, AsyncOpenAI singleton exists |
| `fastapi` | >=0.115.0 | API routes, StreamingResponse | Already installed |

### Supporting (new additions)

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| None needed | — | — | All required libs already present |

**No new Python dependencies needed.** The existing `opensearch-py`, `openai`, and `fastapi` cover all requirements.

Frontend additions:
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `react-highlight-words` | latest | Highlight query terms in snippet text | SRCH-01: highlight matched terms in results |

```bash
# Frontend only
cd frontend && npm install react-highlight-words
```

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Plain kNN query | Hybrid search (BM25 + kNN via normalization processor) | Hybrid requires search pipeline setup in OpenSearch, adds operational complexity. Pure kNN is adequate for v1 semantic search. |
| OpenSearch highlight | Frontend substring highlight | OpenSearch highlight works on `text` field with standard tokenizer; reliable for keyword search. Frontend highlight (react-highlight-words) is simpler for keyword overlay on top of semantic results. Both may be used together. |
| StreamingResponse (SSE) | WebSocket | SSE is simpler, unidirectional (server→client), browser-native, sufficient for chat-style streaming. |
| Plain fetch + ReadableStream | EventSource API | Fetch with ReadableStream works through Next.js proxy; EventSource does not support POST or cookies easily. |

---

## Architecture Patterns

### Recommended Project Structure

```
src/
├── api/
│   ├── search.py          # POST /api/search — semantic search + keyword search
│   └── ask.py             # POST /api/ask — RAG Q&A with streaming response
├── services/
│   └── search_service.py  # SearchService: embed_query(), search_chunks(), ask_gpt()
└── models/
    └── search.py          # Pydantic models: SearchRequest, SearchResult, AskRequest

frontend/app/
└── search/
    └── page.tsx           # Search + Q&A UI with filters, results list, doc preview
```

### Pattern 1: Semantic Search with kNN + Filter

**What:** Embed the user query with `text-embedding-3-small`, then run a kNN query against `chunk_embedding` with a `filter` clause scoping to `owner` and optionally `collection`/`mimetype`/`indexed_time`.

**When to use:** SRCH-01, SRCH-03 — text search with relevant chunk results.

**Query body:**
```python
# Source: verified against docs.opensearch.org/2.5/search-plugins/knn/filter-search-knn/
body = {
    "size": k,
    "query": {
        "knn": {
            "chunk_embedding": {
                "vector": query_vector,  # list[float], 1536 dims
                "k": k,
                "filter": {
                    "bool": {
                        "must": [
                            {"term": {"owner": owner_id}},
                            # Optional additional filters:
                            # {"term": {"collection": collection_id}},
                            # {"term": {"mimetype": mime_type}},
                            # {"range": {"indexed_time": {"gte": date_from}}},
                        ]
                    }
                }
            }
        }
    },
    "_source": ["document_id", "filename", "mimetype", "page", "text",
                "collection", "indexed_time"],
}
```

**Key note on disk_ann/jvector filter support:** The `filter` parameter inside the `knn` clause works for **Lucene** engine with efficient filtering. For `disk_ann`/`jvector` engine (currently configured), the `filter` clause may execute as post-filter (ANN first, then filter), which means fewer than `k` results can be returned when filters are restrictive. For owner-scoped search this is acceptable since owner is always required. **Alternative:** wrap the knn query in a `bool.must` with `bool.filter` term clauses — this is a standard post-filter approach that works with all engines:

```python
# Safer universal approach — works with disk_ann/jvector engine
body = {
    "size": k,
    "query": {
        "bool": {
            "must": [
                {
                    "knn": {
                        "chunk_embedding": {
                            "vector": query_vector,
                            "k": k,
                        }
                    }
                }
            ],
            "filter": [
                {"term": {"owner": owner_id}},
                # Optional: {"term": {"collection": collection_id}},
            ]
        }
    },
    "_source": ["document_id", "filename", "mimetype", "page", "text",
                "collection", "indexed_time"],
}
```

### Pattern 2: Full-Text Keyword Search with Highlights

**What:** `multi_match` query on the `text` field with `highlight` to return annotated fragments.

**When to use:** Complement to semantic search; also useful for the SRCH-04 snippet preview.

```python
# Source: verified against docs.opensearch.org highlight docs + web search results
body = {
    "size": k,
    "query": {
        "bool": {
            "must": [
                {"multi_match": {"query": query_text, "fields": ["text", "filename"]}}
            ],
            "filter": [
                {"term": {"owner": owner_id}},
            ]
        }
    },
    "highlight": {
        "fields": {
            "text": {
                "fragment_size": 200,
                "number_of_fragments": 3,
                "pre_tags": ["<mark>"],
                "post_tags": ["</mark>"],
            }
        }
    },
    "_source": ["document_id", "filename", "mimetype", "page",
                "collection", "indexed_time"],
}
```

Response fragments appear at `hit["highlight"]["text"]` as a list of strings with `<mark>` tags.

**Decision:** For SRCH-01, use **semantic search** (kNN) as primary mode, with the `text` field returned in `_source` for display. Keyword highlighting is a bonus for exact matches — implement highlight on the backend and return fragments in the API response.

### Pattern 3: RAG Q&A with Streaming

**What:** 1) Embed user question, 2) kNN search for top-5 chunks, 3) inject chunk texts into GPT system+user message, 4) stream response back via FastAPI StreamingResponse + SSE.

**When to use:** SRCH-02 — natural language Q&A.

**Backend (FastAPI):**
```python
# Source: sevalla.com/blog/real-time-openai-streaming-fastapi/ + OpenAI docs
from fastapi.responses import StreamingResponse

@router.post("/ask")
async def ask(body: AskRequest, current_user: dict = Depends(get_current_user)):
    search_service = get_search_service()

    # 1. Embed question
    query_embedding = await embed_query(body.question)

    # 2. Retrieve top-5 chunks (kNN with owner filter)
    chunks = await search_service.search_chunks(
        query_vector=query_embedding,
        owner=current_user["id"],
        collection=body.collection,
        k=5,
    )

    # 3. Build context string
    context = "\n\n---\n\n".join(
        f"[{c['filename']} p.{c['page']}]\n{c['text']}" for c in chunks
    )

    # 4. Stream GPT response
    async def generate():
        stream = await openai_client.chat.completions.create(
            model="gpt-4o-mini",
            stream=True,
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You are a helpful assistant. Answer the user's question "
                        "using ONLY the provided document context. "
                        "If the answer is not in the context, say so."
                    ),
                },
                {
                    "role": "user",
                    "content": (
                        f"Context:\n{context}\n\n"
                        f"Question: {body.question}"
                    ),
                },
            ],
        )
        async for chunk in stream:
            delta = chunk.choices[0].delta.content
            if delta:
                yield f"data: {delta}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
```

**Frontend (Next.js) — consuming SSE stream:**
```typescript
// Source: pattern from upstash.com/blog/sse-streaming-llm-responses
const res = await fetch("/api/ask", {
  method: "POST",
  credentials: "include",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ question, collection }),
});

const reader = res.body!.getReader();
const decoder = new TextDecoder();

while (true) {
  const { done, value } = await reader.read();
  if (done) break;
  const text = decoder.decode(value);
  const lines = text.split("\n");
  for (const line of lines) {
    if (line.startsWith("data: ")) {
      const data = line.slice(6);
      if (data === "[DONE]") break;
      setAnswer(prev => prev + data);
    }
  }
}
```

### Pattern 4: Filter Parameters (SRCH-03)

Filters map to OpenSearch query terms:

| UI Filter | OpenSearch Field | Query Type |
|-----------|-----------------|------------|
| Tipo de documento | `mimetype` | `term` filter |
| Data de upload (from) | `indexed_time` | `range` filter with `gte` |
| Data de upload (to) | `indexed_time` | `range` filter with `lte` |
| Coleção | `collection` | `term` filter |

These are passed as optional request body fields and added to the `bool.filter` array only when present.

### Pattern 5: Document Preview (SRCH-04)

The existing GET `/api/documents` endpoint returns `document_id` and `filename`. For the preview panel, use the search result's `text` and `page` fields. Full document content preview can be shown from the chunk text returned in search results — no new file serving endpoint needed for v1.

For side-by-side layout: CSS grid or flex `<div class="grid grid-cols-1 lg:grid-cols-2">` — left: search results list, right: selected chunk with full text context.

### Anti-Patterns to Avoid

- **Fetching all documents and filtering client-side:** Never load all chunks from OpenSearch into Python and filter in memory. Always push filters into the query.
- **Using the same embedding for question and for filter:** The embedding is purely for vector similarity; the owner/collection filters are separate metadata filters.
- **Calling OpenAI without a context length guard:** The top-5 chunks from 1536-dim embeddings are typically 200-500 tokens each; total context is well within gpt-4o-mini's 128k context. Still, truncate chunks at ~500 tokens each as a safeguard.
- **Streaming without `X-Accel-Buffering: no` header:** nginx (if used as proxy) buffers SSE by default. Always include this header.
- **Using `model="gpt-3.5-turbo"` for new code:** gpt-4o-mini is the current cost-effective default (better quality, similar price). Use `gpt-4o-mini` unless told otherwise.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Text highlighting in results | Custom regex substring search | OpenSearch `highlight` API (backend) + `react-highlight-words` (frontend) | Edge cases with Unicode, tokenization, HTML safety |
| Context assembly for GPT | Complex chunking/token counting | Simple top-k concatenation with separator | For 5 chunks × ~500 tokens, manual assembly is fine; no framework needed |
| SSE streaming parser | Custom binary parser | `ReadableStream` + `TextDecoder` line splitting | Browser native, handles encoding correctly |
| Embedding caching | Redis/custom cache | None for v1 | Query volume doesn't justify cache complexity |

**Key insight:** In a project with plain singletons and in-memory stores, avoid introducing framework abstractions (LangChain, LlamaIndex). The existing `AsyncOpenAI` + `AsyncOpenSearch` pattern is the right level of abstraction.

---

## Common Pitfalls

### Pitfall 1: kNN returns 0 results when filter is too restrictive

**What goes wrong:** With `disk_ann`/`jvector` engine, when the filter is applied as post-filter, ANN returns `k` results from the full index, and then filtering by `owner` eliminates most results. If a user has fewer indexed chunks than `k`, results can be empty.

**Why it happens:** The `disk_ann` engine does not guarantee efficient pre-filtering like the Lucene engine.

**How to avoid:** Use `bool.filter` wrapping the knn query (universal post-filter pattern shown in Pattern 1 above) rather than a filter inside the knn clause. Also set `k` to a reasonable value (e.g. 20) while returning `size: 10` — the bool filter will narrow results after retrieval.

**Warning signs:** Empty results despite documents existing for the user.

### Pitfall 2: Streaming response buffered by Next.js route handler

**What goes wrong:** If the Next.js API proxy route (`app/api/...`) is used to proxy the FastAPI streaming endpoint, Next.js may buffer the entire response before forwarding.

**Why it happens:** Next.js route handlers use standard `Response` objects; SSE pass-through requires explicit streaming setup.

**How to avoid:** Call the FastAPI backend directly from the frontend using the absolute URL (or through a proper proxy configuration in `next.config.mjs`). Alternatively, use Next.js `fetch` with `cache: 'no-store'` and forward the readable stream directly using `new Response(upstreamResponse.body)`.

**Warning signs:** Answer only appears after full completion, not incrementally.

### Pitfall 3: `collection` field missing from index mapping for some chunks

**What goes wrong:** Documents indexed before Phase 3 (before the `collection` mapping was added) may have `null` or missing `collection`. Filtering by `term: {collection: null}` does not work in OpenSearch — `null` is represented as the absence of the field.

**Why it happens:** OpenSearch does not store null values for keyword fields.

**How to avoid:** When filtering by collection, check if `collection_id` is provided and non-null before adding the filter term. To find documents with no collection, use `must_not: [{exists: {field: "collection"}}]`.

### Pitfall 4: Embedding the question with wrong model

**What goes wrong:** Using a different embedding model for search than was used for indexing produces meaningless similarity scores.

**Why it happens:** The vector spaces are model-specific; embeddings from different models are incompatible.

**How to avoid:** Always use `EMBED_MODEL = "text-embedding-3-small"` (the hardcoded constant from `settings.py`) for query embedding. Never change this without reindexing all chunks.

### Pitfall 5: GPT hallucinates without context

**What goes wrong:** If kNN returns no results (or context is empty), GPT answers from training data rather than document context, giving confident but wrong answers.

**Why it happens:** The system prompt says "use context" but GPT can still answer without it.

**How to avoid:** Check chunk count before calling GPT. If `len(chunks) == 0`, return a clear message: "Nenhum trecho relevante encontrado nos seus documentos." Do not call GPT.

---

## Code Examples

### SearchService class structure

```python
# src/services/search_service.py
class SearchService:
    def __init__(self, opensearch_client, openai_client):
        self.opensearch = opensearch_client
        self.openai = openai_client

    async def embed_query(self, query: str) -> list[float]:
        resp = await self.openai.embeddings.create(
            model=EMBED_MODEL, input=query
        )
        return resp.data[0].embedding

    async def search_chunks(
        self,
        query_vector: list[float],
        owner: str,
        k: int = 10,
        collection: str | None = None,
        mimetype: str | None = None,
        date_from: str | None = None,
        date_to: str | None = None,
    ) -> list[dict]:
        filters = [{"term": {"owner": owner}}]
        if collection:
            filters.append({"term": {"collection": collection}})
        if mimetype:
            filters.append({"term": {"mimetype": mimetype}})
        if date_from or date_to:
            date_range = {}
            if date_from:
                date_range["gte"] = date_from
            if date_to:
                date_range["lte"] = date_to
            filters.append({"range": {"indexed_time": date_range}})

        body = {
            "size": k,
            "query": {
                "bool": {
                    "must": [
                        {
                            "knn": {
                                "chunk_embedding": {
                                    "vector": query_vector,
                                    "k": k,
                                }
                            }
                        }
                    ],
                    "filter": filters,
                }
            },
            "_source": ["document_id", "filename", "mimetype", "page",
                        "text", "collection", "indexed_time"],
        }
        result = await self.opensearch.search(index=INDEX_NAME, body=body)
        return [
            {**hit["_source"], "_score": hit["_score"], "_id": hit["_id"]}
            for hit in result["hits"]["hits"]
        ]
```

### Pydantic models

```python
# src/models/search.py
from pydantic import BaseModel

class SearchRequest(BaseModel):
    query: str
    k: int = 10
    collection: str | None = None
    mimetype: str | None = None
    date_from: str | None = None  # ISO 8601
    date_to: str | None = None

class SearchResult(BaseModel):
    document_id: str
    filename: str
    mimetype: str
    page: int
    text: str
    collection: str | None
    indexed_time: str
    score: float

class AskRequest(BaseModel):
    question: str
    collection: str | None = None
```

### Dependency registration

```python
# Add to src/dependencies.py
_search_service = None

def get_search_service():
    global _search_service
    if _search_service is None:
        from services.search_service import SearchService
        _search_service = SearchService(
            opensearch_client=get_opensearch_client(),
            openai_client=get_openai_client(),
        )
    return _search_service
```

### Frontend API client additions

```typescript
// Add to frontend/lib/api.ts
export interface SearchResult {
  document_id: string;
  filename: string;
  mimetype: string;
  page: number;
  text: string;
  collection: string | null;
  indexed_time: string;
  score: number;
}

export interface SearchRequest {
  query: string;
  k?: number;
  collection?: string | null;
  mimetype?: string | null;
  date_from?: string | null;
  date_to?: string | null;
}

export async function searchDocuments(req: SearchRequest): Promise<SearchResult[]> {
  const res = await fetch("/api/search", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(req),
  });
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    throw new Error(json.detail ?? `Erro ${res.status}`);
  }
  return res.json();
}

export async function askQuestion(
  question: string,
  onChunk: (text: string) => void,
  collection?: string | null,
): Promise<void> {
  const res = await fetch("/api/ask", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, collection }),
  });
  if (!res.ok) throw new Error(`Erro ${res.status}`);

  const reader = res.body!.getReader();
  const decoder = new TextDecoder();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const text = decoder.decode(value, { stream: true });
    for (const line of text.split("\n")) {
      if (line.startsWith("data: ")) {
        const data = line.slice(6).trim();
        if (data && data !== "[DONE]") onChunk(data);
      }
    }
  }
}
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| HNSW (nmslib) | disk_ann / jvector | OpenSearch 2.17+ | Lower memory usage at scale; same query API |
| `gpt-3.5-turbo` for RAG | `gpt-4o-mini` | 2024 | Better quality, similar cost |
| Custom SSE parser | `ReadableStream` + `TextDecoder` | Browser standard | Native, no library needed |
| LangChain for RAG chains | Plain `AsyncOpenAI` calls | Stable 2024 pattern | Less abstraction, more control, simpler debugging |

**Deprecated/outdated:**
- `gpt-3.5-turbo`: Use `gpt-4o-mini` for new code.
- `knn_query` inside `bool.should`: Use `bool.must` for kNN to ensure it's always executed as primary retrieval.

---

## Open Questions

1. **disk_ann filter compatibility**
   - What we know: The `filter` clause inside the knn query works with Lucene engine (efficient filtering). With disk_ann/jvector it may behave as post-filter.
   - What's unclear: Whether OpenSearch 2.19's jvector engine supports the `filter` parameter as an efficient pre-filter or always as post-filter.
   - Recommendation: Use the safe `bool.must + bool.filter` wrapping pattern (Pattern 1, alternative query) which works with all engines. Test with `k=20, size=10` to mitigate post-filter result reduction.

2. **SRCH-04 "document preview" scope**
   - What we know: The requirement says "ver o preview do documento original ao lado do trecho encontrado".
   - What's unclear: Does this mean a PDF viewer / iframe, or just showing the chunk text in a panel?
   - Recommendation: For v1, show the chunk `text` content in a right panel when a result is clicked. Full PDF rendering (iframe, pdf.js) is out of scope unless explicitly requested.

3. **Hybrid search necessity**
   - What we know: Pure semantic (kNN) search handles conceptual queries well. Exact keyword matches ("CPF 123.456") may score poorly on kNN.
   - What's unclear: User expectations for exact-match queries.
   - Recommendation: Implement kNN-only search for v1. Keyword search (`multi_match`) can be added as a toggle if users report missing exact matches.

---

## Sources

### Primary (HIGH confidence)
- `docs.opensearch.org/2.5/search-plugins/knn/filter-search-knn/` — kNN filter query syntax verified (filter inside knn clause, bool.must wrapping pattern)
- `github.com/opensearch-project/opensearch-py/blob/main/guides/plugins/knn.md` — Python kNN query via `client.search()`
- `aiven.io/developer/retrieval-augmented-generation-openai-opensearch` — Complete RAG pattern: embed → kNN search → GPT context injection
- `sevalla.com/blog/real-time-openai-streaming-fastapi/` — FastAPI StreamingResponse + SSE pattern with `AsyncOpenAI`

### Secondary (MEDIUM confidence)
- `docs.opensearch.org/latest/search-plugins/searching-data/highlight/` — OpenSearch highlight API (fragment_size, pre_tags, number_of_fragments)
- `upstash.com/blog/sse-streaming-llm-responses` — Next.js ReadableStream SSE consumption pattern
- `community.openai.com` — RAG prompt structure: system message + labeled context block + user query

### Tertiary (LOW confidence)
- Various blog posts confirming that disk_ann/jvector filter behavior differs from Lucene — not verified against official OpenSearch 2.19 release notes; treat as hypothesis

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — no new libraries needed; all verified against installed versions
- Architecture: HIGH — kNN query syntax verified from official docs; RAG pattern from working code example
- Filter semantics (disk_ann): MEDIUM — general behavior documented; disk_ann-specific filter docs inaccessible in WebFetch
- Pitfalls: HIGH — derived from official docs and real observed behavior patterns
- Streaming patterns: HIGH — verified from multiple official and authoritative sources

**Research date:** 2026-03-14
**Valid until:** 2026-06-14 (OpenSearch and OpenAI APIs are stable; 90-day validity)
