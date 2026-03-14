---
phase: 04-busca-e-ai
plan: 01
subsystem: api
tags: [opensearch, knn, sse, streaming, gpt-4o-mini, openai, fastapi, nextjs]

# Dependency graph
requires:
  - phase: 02-ingestao
    provides: OpenSearch index with chunk_embedding vectors, embedding pipeline
  - phase: 03-gestao
    provides: Collection field mapping, document management
provides:
  - SearchService with semantic kNN search and filters
  - POST /api/search endpoint returning ranked chunks
  - POST /api/ask endpoint with SSE streaming GPT answers
  - Next.js proxy SSE passthrough (ReadableStream)
affects: [04-02 (frontend search/ask UI)]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "bool.must[knn] + bool.filter pattern for OpenSearch kNN with ownership"
    - "SSE streaming via FastAPI StreamingResponse with data: lines and [DONE] sentinel"
    - "Next.js proxy SSE detection via content-type and ReadableStream passthrough"

key-files:
  created:
    - src/models/search.py
    - src/services/search_service.py
    - src/api/search.py
    - src/api/ask.py
  modified:
    - src/dependencies.py
    - src/main.py
    - frontend/app/api/[...path]/route.ts

key-decisions:
  - "bool.must[knn] + bool.filter[owner + optional] for engine-compatible filtered kNN"
  - "gpt-4o-mini as RAG answer model for cost efficiency"
  - "No GPT call when zero chunks match -- returns static message instead"

patterns-established:
  - "SSE format: data: {content}\\n\\n lines ending with data: [DONE]\\n\\n"
  - "SearchService singleton in dependencies.py (opensearch + openai clients)"

# Metrics
duration: 3min
completed: 2026-03-14
---

# Phase 4 Plan 1: Search and AI Backend Summary

**Semantic kNN search with filters via POST /api/search, GPT-4o-mini RAG answers streamed as SSE via POST /api/ask, Next.js proxy SSE passthrough**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-14T23:24:25Z
- **Completed:** 2026-03-14T23:27:37Z
- **Tasks:** 2
- **Files modified:** 7

## Accomplishments
- SearchService with embed_query and search_chunks (kNN + owner/collection/mimetype/date filters)
- POST /api/search returns ranked chunks with document metadata and relevance scores
- POST /api/ask streams GPT-4o-mini answers as SSE, returns static message when no chunks found
- Next.js proxy detects text/event-stream and passes ReadableStream without buffering

## Task Commits

Each task was committed atomically:

1. **Task 1: Backend -- SearchService, search endpoint, ask endpoint with SSE streaming** - `8412e17` (feat)
2. **Task 2: Fix Next.js proxy to support SSE streaming passthrough** - `221e623` (feat)

## Files Created/Modified
- `src/models/search.py` - Pydantic models for SearchRequest, SearchResult, AskRequest
- `src/services/search_service.py` - SearchService with embed_query and search_chunks
- `src/api/search.py` - POST /api/search endpoint with auth and filters
- `src/api/ask.py` - POST /api/ask endpoint with SSE streaming GPT response
- `src/dependencies.py` - Added get_search_service() singleton factory
- `src/main.py` - Registered search and ask routers
- `frontend/app/api/[...path]/route.ts` - SSE streaming passthrough for text/event-stream

## Decisions Made
- bool.must[knn] + bool.filter pattern chosen for OpenSearch engine compatibility (vs script_score)
- gpt-4o-mini selected as RAG answer model (cost-efficient, sufficient quality for document QA)
- No GPT call when zero chunks match -- avoids hallucination, returns deterministic message
- System prompt instructs "answer ONLY from context" and "respond in same language as question"

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- Search and ask backend fully operational, ready for frontend UI (04-02)
- OPENAI_API_KEY must be set in .env for embedding and GPT calls to work

---
*Phase: 04-busca-e-ai*
*Completed: 2026-03-14*
