# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-03-14)

**Core value:** Usuarios de negocio encontram informacoes especificas em grandes volumes de documentos variados em segundos, com trechos relevantes destacados e respostas contextuais via AI.
**Current focus:** Phase 3 - Gestao (Document & Collection Management)

## Current Position

Phase: 3 of 4 (Gestao) — Phase complete
Plan: 1 of 1 in phase 3
Status: Phase 3 complete — ready for Phase 4
Last activity: 2026-03-14 - Completed 03-01-PLAN.md (collection CRUD, document management, frontend pages)

Progress: [███████░░░] 75% (5/~7 total plans estimated)

## Performance Metrics

**Velocity:**
- Total plans completed: 5
- Average duration: 10 min
- Total execution time: 49 min

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 01-foundation | 2/2 COMPLETE | 24 min | 12 min |
| 02-ingestao | 2/2 COMPLETE | 9 min | 4.5 min |
| 03-gestao | 1/1 COMPLETE | 16 min | 16 min |

**Recent Trend:**
- Last 5 plans: 8 min, 6 min, 3 min, 16 min
- Trend: Phase 3 larger scope (backend + frontend in one plan)

*Updated after each plan completion*

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- [Init]: Stack OpenRAG (FastAPI + Next.js + OpenSearch + Docling) escolhido como base arquitetural
- [Init]: OpenAI GPT como unico LLM provider para v1
- [Init]: Deploy via Docker Compose on-premise, sem dependencia de cloud
- [01-01]: uv como package manager Python para lockfile reproducivel
- [01-01]: OpenSearch 2.19.0 com DISABLE_SECURITY_PLUGIN=true para dev local (sem TLS)
- [01-01]: Non-root Docker user openrag uid 103000 por seguranca
- [01-01]: Next.js output: standalone para otimizacao Docker
- [01-01]: OPENRAG_BACKEND_HOST NAO no env block do next.config.ts — lido em runtime pelo route handler
- [01-01]: Fail-fast em settings.py: SESSION_SECRET, OPENSEARCH_PASSWORD, ADMIN_PASSWORD obrigatorios
- [01-02]: httpOnly cookie (auth_token, 7-day) para JWT — sobrevive page refresh sem JS storage
- [01-02]: In-memory user store com seed no startup — sem DB para Phase 1
- [01-02]: Proxy Next.js prepend api/ prefix: /api/[...path] recebe path sem "api/", backend espera /api/*
- [01-02]: pwdlib PasswordHash.recommended() seleciona Argon2 automaticamente
- [02-01]: Singleton factories em dependencies.py como funcoes simples (nao FastAPI Depends) — background tasks precisam dos clients fora do request context
- [02-01]: text-embedding-3-small hardcoded 1536 dims para v1; configuravel sera fase posterior
- [02-01]: docling-serve NAO no depends_on do backend — demora 60-120s para carregar modelos ML; indisponibilidade retorna 503
- [02-01]: Imagens (jpg/png/tiff/bmp/gif) sempre usam do_ocr=true; PDFs usam false por default
- [02-01]: In-memory task store aceito para Phase 2 — sem persistencia, reinicio apaga tasks
- [02-02]: Native HTML5 drag events (no react-dropzone) — bundle pequeno, sem dependencia externa
- [02-02]: Recursive setTimeout polling (nao setInterval) — cancelamento limpo via stopped flag em useEffect cleanup
- [02-02]: Home page usa grid-cols-1 md:grid-cols-2 para cards de navegacao — pronto para Phase 3 (colecoes, busca)
- [03-01]: In-memory collection store follows existing convention (same as auth_service, task_service)
- [03-01]: Collection keyword field added via put_mapping at startup (not INDEX_BODY) for existing index compatibility
- [03-01]: Terms aggregation with top_hits for document listing avoids scanning all chunks

### Pending Todos

- Add OPENAI_API_KEY to .env before first document upload
- docling-serve takes 60-120s to load models on first start — first upload may return 503, retry after

### Blockers/Concerns

- In-memory user store resets on backend restart. Acceptable for Phase 1/2 single-admin.
- In-memory task store (TaskService) resets on backend restart — task status lost. Accepted limitation for Phase 2.
- In-memory collection store (CollectionService) resets on backend restart — collections lost. Accepted limitation.
- OPENAI_API_KEY must be set in .env before document upload will succeed.

## Session Continuity

Last session: 2026-03-14T21:01:00Z
Stopped at: Completed 03-01-PLAN.md — collection CRUD, document management endpoints, frontend management pages
Resume file: None
