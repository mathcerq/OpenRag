---
milestone: v1
audited: 2026-03-14T23:45:00Z
status: tech_debt
scores:
  requirements: 15/15
  phases: 4/4
  integration: 16/18
  flows: 7/7
gaps: []
tech_debt:
  - phase: 02-ingestao
    items:
      - "HIGH: Dedup exists() check uses bare file_hash but chunks indexed as file_hash_i — dedup is dead code for all documents"
      - "In-memory task store resets on backend restart"
  - phase: 01-foundation
    items:
      - "OpenSearch DISABLE_SECURITY_PLUGIN=true but password required in settings.py — works but misleading"
      - "OpenSearch client uses use_ssl=False, verify_certs=False — insecure for production"
      - "In-memory user store resets on backend restart"
  - phase: 04-busca-e-ai
    items:
      - "Search results render collection UUID instead of human-readable name"
  - phase: 03-gestao
    items:
      - "In-memory collection store resets on backend restart"
      - "collection field absent (not null) on newly indexed chunks — consistent but imprecise"
  - cross-phase:
    items:
      - "onBatchStarted callback drops totalFiles argument — harmless but inconsistent interface"
---

# v1 Milestone Audit Report

**Audited:** 2026-03-14
**Status:** TECH DEBT (all requirements met, no critical blockers, accumulated issues)

## Requirements Coverage

| Requirement | Description | Phase | Status |
|-------------|-------------|-------|--------|
| INFRA-01 | Docker Compose up sem erros | 1 | SATISFIED |
| INFRA-02 | Configuracao via .env | 1 | SATISFIED |
| INFRA-03 | Health check endpoints | 1 | SATISFIED |
| MGMT-04 | Login email/senha | 1 | SATISFIED |
| INGST-01 | Upload PDFs drag-and-drop | 2 | SATISFIED |
| INGST-02 | Upload imagens com OCR | 2 | SATISFIED |
| INGST-03 | Upload em lote | 2 | SATISFIED |
| INGST-04 | Status do pipeline | 2 | SATISFIED |
| MGMT-01 | Colecoes de documentos | 3 | SATISFIED |
| MGMT-02 | Lista de documentos | 3 | SATISFIED |
| MGMT-03 | Deletar documentos | 3 | SATISFIED |
| SRCH-01 | Busca com trechos destacados | 4 | SATISFIED |
| SRCH-02 | Perguntas em linguagem natural | 4 | SATISFIED |
| SRCH-03 | Filtros por tipo/data/colecao | 4 | SATISFIED |
| SRCH-04 | Preview do documento | 4 | SATISFIED |

**Score: 15/15 requirements satisfied**

## Phase Verifications

| Phase | Verifier Score | Status |
|-------|---------------|--------|
| 1. Foundation | No VERIFICATION.md (pre-verifier) | Confirmed via SUMMARYs |
| 2. Ingestao | 4/4 | Passed |
| 3. Gestao | 11/11 | Passed |
| 4. Busca e AI | 11/11 | Passed |

**Score: 4/4 phases complete and verified**

## Cross-Phase Integration

| From | To | Via | Status |
|------|----|-----|--------|
| Phase 1 auth | All endpoints | `Depends(get_current_user)` | WIRED |
| Phase 1 proxy | All API calls | Next.js catch-all with cookie forwarding | WIRED |
| Phase 1 AuthProvider | All pages | `useAuth()` hook | WIRED |
| Phase 2 indexing | Phase 4 search | Same OpenSearch index + embedding model | WIRED |
| Phase 2 owner field | Phase 3/4 queries | Filter by owner in all queries | WIRED |
| Phase 3 collection field | Phase 4 search filter | `{"term": {"collection": id}}` | WIRED |
| Singleton factories | All services | Same opensearch/openai clients | WIRED |
| Frontend api.ts | All 14 backend routes | URL paths match exactly | WIRED |

**Score: 16/18 connections verified (2 minor mismatches)**

## E2E User Flows

| Flow | Steps | Status |
|------|-------|--------|
| Login | Form → POST /api/auth/login → cookie → redirect | Complete |
| Single Upload | Dropzone → upload → docling → embed → index → result | Complete |
| Batch Upload | Multi-file → task → polling → progress → done | Complete |
| Document Management | List → delete/move collection → OpenSearch sync | Complete |
| Collection Management | Create → list → delete with unassign | Complete |
| Semantic Search | Query → embed → kNN → results with highlights + preview | Complete |
| AI Q&A | Question → embed → chunks → GPT stream → SSE → display | Complete |

**Score: 7/7 flows complete end-to-end**

## Findings

### HIGH Severity

**1. Dedup check is dead code (Phase 2)**

`DocumentService.process_upload_file` checks `self.opensearch.exists(index=INDEX_NAME, id=file_hash)` but chunks are indexed as `{file_hash}_{i}`. No document ever has `_id == file_hash` (without suffix). Re-uploading the same file creates duplicate chunks every time.

- **Impact:** Storage waste, duplicate search results for re-uploaded documents
- **Fix:** Check `exists(id=f"{file_hash}_0")` instead, or use `search` with `term` filter on `document_id`

### MEDIUM Severity

**2. Search results show collection UUID, not name (Phase 4)**

Search result cards render `result.collection` which is a raw UUID. The documents page has a `collectionName()` lookup but the search page lacks this. Users see UUIDs instead of collection names.

- **Impact:** UX confusion — user cannot identify which collection a result belongs to
- **Fix:** Add same `collectionName()` lookup using the already-loaded `collections` state

**3. OpenSearch security disabled but credentials required (Phase 1)**

`DISABLE_SECURITY_PLUGIN=true` means OpenSearch ignores auth, but `settings.py` requires `OPENSEARCH_PASSWORD` at startup. Client sends credentials over HTTP (`use_ssl=False`). Works but is misleading and insecure for production.

- **Impact:** Configuration confusion; credentials sent over plaintext HTTP
- **Fix:** Acceptable for dev. Production deploy guide should enable security + TLS.

### LOW Severity

**4. onBatchStarted drops totalFiles argument (Phase 2)**

TypeScript silently accepts this. `TaskStatus` re-fetches the count from API so no functional impact.

**5. Collection field absent vs null on new chunks (Phase 2→3)**

Newly indexed chunks lack the `collection` field entirely. Only after `move_document_to_collection` or `unassign` is it set/nulled. Consistent behavior but imprecise data model.

### Accepted Limitations (by design)

- In-memory stores (users, tasks, collections) reset on restart — accepted for v1 single-admin
- OPENAI_API_KEY must be set before upload — documented in pending todos
- docling-serve takes 60-120s to load — first upload may 503

## Tech Debt Summary

| Phase | Items | Severity |
|-------|-------|----------|
| 02-ingestao | Broken dedup, in-memory task store | HIGH, Low |
| 04-busca-e-ai | Collection UUID in search results | Medium |
| 01-foundation | Security config contradiction, in-memory users | Medium, Low |
| 03-gestao | In-memory collections, absent collection field | Low, Low |

**Total: 8 items across 4 phases (1 HIGH, 2 MEDIUM, 5 LOW)**

---

*Audited: 2026-03-14*
*Auditor: Claude (gsd-integration-checker + orchestrator)*
