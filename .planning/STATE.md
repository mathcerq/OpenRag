# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-03-14)

**Core value:** Usuarios de negocio encontram informacoes especificas em grandes volumes de documentos variados em segundos, com trechos relevantes destacados e respostas contextuais via AI.
**Current focus:** Phase 2 - Documents & Search

## Current Position

Phase: 2 of 4 (Ingestao) — Phase complete
Plan: 2 of 2 in phase 2
Status: Phase 2 complete — ready for Phase 3
Last activity: 2026-03-14 - Completed 02-02-PLAN.md (upload frontend — drag-and-drop UI, typed API client, real-time batch polling)

Progress: [████░░░░░░] 50% (4/~8 total plans estimated)

## Performance Metrics

**Velocity:**
- Total plans completed: 4
- Average duration: 8 min
- Total execution time: 33 min

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 01-foundation | 2/2 COMPLETE | 24 min | 12 min |
| 02-ingestao | 2/2 COMPLETE | 9 min | 4.5 min |

**Recent Trend:**
- Last 5 plans: 16 min, 8 min, 6 min, 3 min
- Trend: improving (fastest plan yet at 3 min)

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

### Pending Todos

- Add OPENAI_API_KEY to .env before first document upload
- docling-serve takes 60-120s to load models on first start — first upload may return 503, retry after

### Blockers/Concerns

- In-memory user store resets on backend restart. Acceptable for Phase 1/2 single-admin.
- In-memory task store (TaskService) resets on backend restart — task status lost. Accepted limitation for Phase 2.
- OPENAI_API_KEY must be set in .env before document upload will succeed.

## Session Continuity

Last session: 2026-03-14T14:51:00Z
Stopped at: Completed 02-02-PLAN.md — upload frontend (drag-and-drop UI, batch polling, home nav cards)
Resume file: None
