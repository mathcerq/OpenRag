# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-03-14)

**Core value:** Usuarios de negocio encontram informacoes especificas em grandes volumes de documentos variados em segundos, com trechos relevantes destacados e respostas contextuais via AI.
**Current focus:** Phase 2 - Documents & Search

## Current Position

Phase: 1 of 4 (Foundation) — COMPLETE
Plan: 2 of 2 in phase 1
Status: Phase complete
Last activity: 2026-03-14 - Completed 01-02-PLAN.md (JWT auth — login/me/logout endpoints + frontend auth context)

Progress: [██░░░░░░░░] 25% (2/~8 total plans estimated)

## Performance Metrics

**Velocity:**
- Total plans completed: 2
- Average duration: 12 min
- Total execution time: 24 min

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 01-foundation | 2/2 COMPLETE | 24 min | 12 min |

**Recent Trend:**
- Last 5 plans: 16 min, 8 min
- Trend: improving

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

### Pending Todos

None — Phase 1 complete. Ready to start Phase 2 (Documents & Search).

### Blockers/Concerns

- In-memory user store resets on backend restart. Acceptable for Phase 1 single-admin. Phase 2+ will need DB-backed user store if multi-user required.

## Session Continuity

Last session: 2026-03-14T14:06:09Z
Stopped at: Completed 01-02-PLAN.md — JWT auth end-to-end working via Docker Compose
Resume file: None
