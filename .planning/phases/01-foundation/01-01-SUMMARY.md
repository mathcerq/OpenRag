---
phase: 01-foundation
plan: 01
subsystem: infra
tags: [docker, fastapi, nextjs, opensearch, python, typescript, uv, tailwindcss]

# Dependency graph
requires: []
provides:
  - docker-compose with 3 services: opensearch, openrag-backend, openrag-frontend
  - FastAPI backend skeleton with /health and / endpoints on port 8000
  - Next.js 15 frontend skeleton with Tailwind on port 3000
  - API proxy route forwarding all HTTP methods to backend with cookie passthrough
  - OpenSearch 2.19.0 single-node on port 9200
  - Multi-stage Dockerfiles for backend (Python 3.13 + uv) and frontend (Node 20)
  - Environment configuration pattern via .env.example
affects:
  - 01-02-auth
  - 02-ingestion
  - 03-search
  - 04-rag

# Tech tracking
tech-stack:
  added:
    - fastapi>=0.115.0
    - uvicorn>=0.35.0
    - pyjwt>=2.8.0
    - pwdlib[argon2]>=0.2.0
    - opensearch-py[async]>=3.0.0
    - structlog>=25.4.0
    - httpx>=0.27.0
    - python-dotenv>=1.0.0
    - next@15.5.x
    - react@19
    - tailwindcss@3.4.x
    - "@tanstack/react-query@5"
    - zustand@5
    - react-hook-form@7
    - sonner@2
  patterns:
    - Multi-stage Docker build with uv for Python (base/builder/runtime stages)
    - Non-root user in Docker runtime (openrag uid 103000)
    - Fail-fast settings validation at import time in settings.py
    - Next.js App Router catch-all proxy route for API forwarding
    - output: standalone for Next.js Docker optimization

key-files:
  created:
    - docker-compose.yml
    - .env.example
    - Dockerfile.backend
    - Dockerfile.frontend
    - pyproject.toml
    - uv.lock
    - src/main.py
    - src/config/settings.py
    - src/__init__.py
    - src/config/__init__.py
    - frontend/package.json
    - frontend/next.config.ts
    - frontend/tsconfig.json
    - frontend/tailwind.config.ts
    - frontend/postcss.config.mjs
    - frontend/app/layout.tsx
    - frontend/app/page.tsx
    - frontend/app/globals.css
    - frontend/app/api/[...path]/route.ts
  modified: []

key-decisions:
  - "uv as Python package manager (not pip) for lockfile reproducibility"
  - "OpenSearch 2.19.0 with DISABLE_SECURITY_PLUGIN=true for local dev simplicity"
  - "Non-root Docker user openrag uid 103000 for security"
  - "Next.js output: standalone for optimized Docker images"
  - "OPENRAG_BACKEND_HOST NOT in next.config env block - read at runtime in route handlers"
  - "Fail-fast on SESSION_SECRET, OPENSEARCH_PASSWORD, ADMIN_PASSWORD missing"

patterns-established:
  - "Docker healthchecks on all services with start_period for slow startup tolerance"
  - "depends_on with condition: service_healthy for proper startup ordering"
  - "API proxy in Next.js App Router forwards all methods + Cookie header explicitly"
  - "structlog for structured logging in Python backend"

# Metrics
duration: 16min
completed: 2026-03-14
---

# Phase 1 Plan 01: Backend Skeleton + Docker Infrastructure Summary

**Docker Compose stack with FastAPI/Python 3.13 + Next.js 15 + OpenSearch 2.19.0, all building and starting healthy with a single `docker-compose up --build` command**

## Performance

- **Duration:** 16 min
- **Started:** 2026-03-14T13:37:37Z
- **Completed:** 2026-03-14T13:53:52Z
- **Tasks:** 2
- **Files modified:** 19

## Accomplishments

- Three-service Docker Compose stack (OpenSearch + FastAPI backend + Next.js frontend) with healthchecks and dependency ordering
- FastAPI backend with /health and / routes, structured logging via structlog, CORS middleware, fail-fast settings validation
- Next.js 15 frontend with Tailwind CSS, API catch-all proxy forwarding all HTTP methods to backend with cookie passthrough
- Multi-stage Dockerfiles: Python 3.13 with uv (non-root user uid 103000) and Node 20 slim with curl for healthchecks
- Full stack verified: `curl http://localhost:3000/api/health` proxies through to backend returning `{"status":"ok"}`

## Task Commits

Each task was committed atomically:

1. **Task 1: Backend skeleton + Docker infrastructure** - `698ed63` (feat)
2. **Task 2: Frontend skeleton + API proxy** - `dc87426` (feat)
3. **Fix: next.config.ts env baking bug** - `e03eaa5` (fix)

**Plan metadata:** (docs commit follows)

## Files Created/Modified

- `docker-compose.yml` - 3 services with healthchecks, volumes, dependency ordering
- `.env.example` - All required environment variables with comments
- `Dockerfile.backend` - Multi-stage Python 3.13 build with uv, non-root openrag user
- `Dockerfile.frontend` - Node 20-slim with curl, npm ci + build
- `pyproject.toml` - Python dependencies: fastapi, uvicorn, pyjwt, pwdlib, opensearch-py, structlog
- `uv.lock` - Lockfile generated from pyproject.toml (44 packages resolved)
- `src/main.py` - FastAPI app with /, /health routes, CORS, structlog startup log
- `src/config/settings.py` - Environment loading with fail-fast on missing required vars
- `frontend/package.json` - Next.js 15, React 19, Tailwind, tanstack-query, zustand
- `frontend/next.config.ts` - Standalone output (no env block - runtime vars read directly)
- `frontend/app/api/[...path]/route.ts` - Catch-all proxy: GET/POST/PUT/DELETE/PATCH + Cookie forwarding
- `frontend/app/layout.tsx` - Root layout with pt-BR locale and OpenRAG metadata
- `frontend/app/page.tsx` - Landing page with "OpenRAG" / "Plataforma funcionando"

## Decisions Made

- **uv as package manager:** Reproducible lockfile, fast installs, first-class Python 3.13 support
- **OpenSearch 2.19.0 with DISABLE_SECURITY_PLUGIN=true:** Avoids TLS/cert complexity for local dev; security can be enabled later for production
- **Non-root Docker user uid 103000:** Defense in depth - container runs without root privileges
- **OPENRAG_BACKEND_HOST NOT in next.config env block:** The `env` block bakes values at build time. Route handlers must read `process.env` at runtime to pick up Docker environment variables

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] next.config.ts env block baked OPENRAG_BACKEND_HOST at build time**
- **Found during:** Task 2 verification (docker-compose up smoke test)
- **Issue:** The `env` block in next.config.ts uses `process.env.OPENRAG_BACKEND_HOST || "localhost"` evaluated at build time, resulting in "localhost" baked into the standalone server bundle. The proxy returned 502 from inside the frontend container.
- **Fix:** Removed OPENRAG_BACKEND_HOST from the `env` block entirely. App Router route handlers read `process.env` directly at runtime, so the Docker container env var `OPENRAG_BACKEND_HOST=openrag-backend` is used correctly.
- **Files modified:** `frontend/next.config.ts`
- **Verification:** `curl http://localhost:3000/api/health` returned `{"status":"ok"}` after fix
- **Committed in:** `e03eaa5` (separate fix commit after Task 2)

---

**Total deviations:** 1 auto-fixed (1 bug - build-time env baking)
**Impact on plan:** Essential fix for Docker runtime correctness. No scope creep.

## Issues Encountered

- `uv` not on PATH initially - installed via Homebrew, then used with explicit PATH
- Docker daemon not running - started Docker Desktop before building images

## User Setup Required

None - no external service configuration required beyond copying `.env.example` to `.env` and setting:
- `SESSION_SECRET` (generate with `openssl rand -hex 32`)
- `OPENSEARCH_PASSWORD` (default Admin@1234 works for dev)
- `ADMIN_PASSWORD` (default changeme123 works for dev)

## Next Phase Readiness

- All services running and healthy - ready for Plan 02 (Authentication)
- Backend structure ready to add auth routes at `/api/auth/*`
- Frontend proxy ready to forward auth requests transparently
- Settings module ready to add JWT/session configuration
- No blockers - foundation is solid

---
*Phase: 01-foundation*
*Completed: 2026-03-14*
