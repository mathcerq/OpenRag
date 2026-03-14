---
phase: 04-busca-e-ai
verified: 2026-03-14T21:00:00Z
status: passed
score: 11/11 must-haves verified
---

# Phase 04: Busca e AI Verification Report

**Phase Goal:** Usuarios encontram informacoes especificas em documentos via busca semantica e perguntas em linguagem natural
**Verified:** 2026-03-14
**Status:** PASSED
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | User can search by text and see results with highlighted snippets | VERIFIED | `frontend/app/search/page.tsx` uses `react-highlight-words` (line 317-323), displays filename, page, score, and text snippet per result |
| 2 | User can ask a natural language question and receive streaming GPT answer | VERIFIED | `src/api/ask.py` streams GPT-4o-mini via SSE; `frontend/app/search/page.tsx` renders streaming answer via `askQuestion()` callback |
| 3 | User can filter results by document type, date, and collection | VERIFIED | Filter panel in `frontend/app/search/page.tsx` (lines 196-276) with collection dropdown, mimetype dropdown, date_from/date_to inputs; all passed to `searchDocuments()` which POSTs to `/api/search` |
| 4 | User can see document preview alongside search results | VERIFIED | `frontend/app/search/page.tsx` uses `lg:grid-cols-5` layout (3+2 split) with preview panel showing full chunk text when a result is clicked (lines 340-376) |

**Score:** 4/4 truths verified

### Required Artifacts — Backend

| Artifact | Status | Details |
|----------|--------|---------|
| `src/api/search.py` | VERIFIED | 24 lines, real implementation: embeds query, calls `search_chunks` with all filters, returns results. Registered in `main.py` |
| `src/api/ask.py` | VERIFIED | 77 lines, real implementation: embeds question, retrieves top-5 chunks, streams GPT-4o-mini via SSE, handles no-context case with message. Registered in `main.py` |
| `src/services/search_service.py` | VERIFIED | 69 lines, real implementation: `embed_query` calls text-embedding model, `search_chunks` builds bool.must[knn]+bool.filter[owner+optional] query against OpenSearch |
| `src/models/search.py` | VERIFIED | 27 lines, Pydantic models: `SearchRequest` (query, k, collection, mimetype, date_from, date_to), `SearchResult` (document_id, filename, mimetype, page, text, collection, indexed_time, score), `AskRequest` (question, collection) |
| `src/dependencies.py` | VERIFIED | `get_search_service()` singleton factory (lines 109-118) creates `SearchService(opensearch_client, openai_client)` |

### Required Artifacts — Frontend

| Artifact | Status | Details |
|----------|--------|---------|
| `frontend/app/search/page.tsx` | VERIFIED | 416 lines, full implementation: search mode + ask mode tabs, text input, filter panel, result list with highlights, preview panel, streaming answer display, auth guard |
| `frontend/lib/api.ts` (search/ask functions) | VERIFIED | `searchDocuments()` POSTs to `/api/search` with credentials, `askQuestion()` POSTs to `/api/ask` and reads SSE stream via ReadableStream reader, parses `data:` lines |
| `frontend/app/api/[...path]/route.ts` | VERIFIED | SSE passthrough: detects `text/event-stream` content-type and returns raw `Response(backendResponse.body)` without buffering (lines 51-57) |
| `react-highlight-words` in `package.json` | VERIFIED | Listed in dependencies as `^0.21.0` and types as `@types/react-highlight-words ^0.20.1` |
| Home page link to `/search` | VERIFIED | `frontend/app/page.tsx` has a "Busca" navigation card with `href="/search"` |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `search/page.tsx` | `/api/search` | `searchDocuments()` in `lib/api.ts` | WIRED | Calls `fetch("/api/search", {method:"POST"})` with JSON body including filters |
| `search/page.tsx` | `/api/ask` | `askQuestion()` in `lib/api.ts` | WIRED | Calls `fetch("/api/ask", {method:"POST"})`, reads SSE stream via `reader.read()` loop |
| Next.js proxy | Backend `/api/search` | `[...path]/route.ts` | WIRED | Forwards POST with cookies, SSE passthrough for streaming responses |
| `src/api/search.py` | `SearchService` | `get_search_service()` dependency | WIRED | Router calls `get_search_service()` which returns singleton with opensearch+openai clients |
| `src/api/ask.py` | `SearchService` + OpenAI | `get_search_service()` + `get_openai_client()` | WIRED | Embeds via search_service, retrieves chunks, then streams GPT via openai_client |
| `SearchService` | OpenSearch | `opensearch.search(index=INDEX_NAME)` | WIRED | Builds kNN query with bool.must + bool.filter, executes against OpenSearch index |
| `SearchService` | OpenAI Embeddings | `openai.embeddings.create(model=EMBED_MODEL)` | WIRED | Embeds query text using configured embedding model |
| Routers | FastAPI app | `app.include_router()` | WIRED | Both `search_router` and `ask_router` included in `main.py` |

### Must-Have Checklist (from Plans)

#### Plan 04-01 (Backend)

| # | Must-Have | Status |
|---|-----------|--------|
| 1 | POST /api/search returns chunks with document_id, filename, mimetype, page, text, collection, indexed_time, score | VERIFIED |
| 2 | POST /api/search supports optional filters: collection, mimetype, date_from, date_to | VERIFIED |
| 3 | POST /api/search embeds query with text-embedding model and runs kNN against chunk_embedding | VERIFIED |
| 4 | POST /api/search uses bool.must[knn] + bool.filter[owner + optional filters] pattern | VERIFIED |
| 5 | POST /api/ask streams GPT response as SSE with data: lines ending in data: [DONE] | VERIFIED |
| 6 | POST /api/ask retrieves top-5 chunks via kNN, builds context, calls gpt-4o-mini with streaming | VERIFIED |
| 7 | POST /api/ask returns 'Nenhum trecho relevante encontrado' when no chunks match (does NOT call GPT) | VERIFIED |
| 8 | POST /api/ask supports optional collection filter | VERIFIED |
| 9 | All endpoints require authentication (401 without valid cookie) | VERIFIED |
| 10 | SearchService singleton registered in dependencies.py with opensearch_client and openai_client | VERIFIED |
| 11 | Next.js proxy route forwards SSE streams without buffering (uses ReadableStream passthrough) | VERIFIED |

#### Plan 04-02 (Frontend)

| # | Must-Have | Status |
|---|-----------|--------|
| 1 | /search page has text input and submit button | VERIFIED |
| 2 | Search displays ranked results with filename, page, score, and text snippet | VERIFIED |
| 3 | Query terms highlighted using react-highlight-words | VERIFIED |
| 4 | Filter panel with collection dropdown, mimetype dropdown, date_from, date_to | VERIFIED |
| 5 | Filters passed to search API | VERIFIED |
| 6 | Ask AI toggle/tab switches modes | VERIFIED |
| 7 | Q&A mode streams GPT answer in real-time | VERIFIED |
| 8 | Clicking result opens preview panel (lg:grid-cols layout) | VERIFIED |
| 9 | Home page has Busca card linking to /search | VERIFIED |
| 10 | react-highlight-words installed as dependency | VERIFIED |
| 11 | Authentication required (redirects to /login) | VERIFIED |

### Anti-Patterns Found

None. No TODO/FIXME/placeholder patterns found in phase files. No stub implementations detected.

### Human Verification Required

### 1. Search Returns Relevant Results
**Test:** Upload a document, wait for indexing, then search for a term from that document
**Expected:** Results appear with highlighted matching text and correct filename/page
**Why human:** Requires running infrastructure (OpenSearch, OpenAI API) and actual document data

### 2. Ask AI Streams Answer
**Test:** Switch to "Perguntar ao AI" tab, ask a question about uploaded documents
**Expected:** GPT answer streams in real-time, character by character
**Why human:** Requires live SSE streaming observation and running GPT API

### 3. Filters Reduce Results
**Test:** Apply collection/type/date filters and verify result set changes
**Expected:** Only matching documents appear in filtered results
**Why human:** Requires actual data with varied collections, types, and dates

### 4. Preview Panel Visual Layout
**Test:** Click a search result on a large screen
**Expected:** Preview panel appears on right side in 3+2 column layout
**Why human:** Visual layout verification requires browser rendering

---

_Verified: 2026-03-14_
_Verifier: Claude (gsd-verifier)_
