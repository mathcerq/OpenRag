---
phase: 01-foundation
plan: 02
subsystem: auth
tags: [jwt, pyjwt, pwdlib, argon2, httponly-cookie, fastapi, nextjs, react-context]

# Dependency graph
requires:
  - phase: 01-01
    provides: FastAPI backend skeleton, Next.js frontend, proxy route handler, settings.py with env vars

provides:
  - JWT-based email/password auth with httpOnly cookie (7-day expiry)
  - Backend endpoints: POST /api/auth/login, GET /api/auth/me, POST /api/auth/logout
  - In-memory user store with Argon2 password hashing via pwdlib
  - get_current_user Depends() for protected FastAPI routes
  - Frontend AuthProvider context with isAuthenticated, user, login, logout
  - Login page with email/password form, error display, redirect flow
  - Protected home page with logout and unauthenticated redirect to /login

affects:
  - 02-documents (needs auth protection on upload/search endpoints)
  - 03-rag (auth-gated query endpoints)
  - 04-ui (can use AuthProvider and useAuth hook directly)

# Tech tracking
tech-stack:
  added:
    - pyjwt (JWT creation and verification, HS256)
    - pwdlib[argon2] (password hashing, already in pyproject.toml)
  patterns:
    - httpOnly cookie auth (auth_token, 7-day max-age, samesite=lax)
    - FastAPI Depends() pattern for current user extraction
    - In-memory user store seeded from env vars on startup
    - React Context + custom hook (useAuth) for auth state management
    - Next.js route proxy prefixes /api/ when forwarding to backend

key-files:
  created:
    - src/session_manager.py
    - src/services/__init__.py
    - src/services/auth_service.py
    - src/api/__init__.py
    - src/api/auth.py
    - src/dependencies.py
    - frontend/contexts/auth-context.tsx
    - frontend/app/login/page.tsx
  modified:
    - src/main.py
    - frontend/app/layout.tsx
    - frontend/app/page.tsx
    - frontend/app/api/[...path]/route.ts

key-decisions:
  - "httpOnly cookie (not Authorization header) for JWT: survives page refresh, not accessible to JS"
  - "In-memory user store: sufficient for Phase 1, no DB dependency required yet"
  - "Proxy prepends api/ prefix: Next.js route is /api/[...path] so path loses leading api/"
  - "pwdlib PasswordHash.recommended() selects Argon2 automatically"

patterns-established:
  - "Backend router prefix includes /api/ (e.g., /api/auth) so proxy must restore it"
  - "get_current_user returns dict {id, email} — consistent shape for all protected routes"
  - "Frontend auth check on mount via /api/auth/me — then isLoading false"

# Metrics
duration: 8min
completed: 2026-03-14
---

# Phase 1 Plan 02: Authentication Summary

**httpOnly JWT cookie auth with Argon2 password hashing — FastAPI login/me/logout endpoints + Next.js AuthProvider context with login page and route protection**

## Performance

- **Duration:** 8 min
- **Started:** 2026-03-14T13:57:31Z
- **Completed:** 2026-03-14T14:06:09Z
- **Tasks:** 2
- **Files modified:** 12

## Accomplishments

- Email/password authentication working end-to-end through Docker Compose
- Backend: JWT created on login, stored in httpOnly cookie, verified on each protected request
- Frontend: AuthProvider context checks session on mount, login page redirects on success, home page redirects unauthenticated users to /login

## Task Commits

1. **Task 1: Backend JWT auth — login/me/logout endpoints** - `6cd0c91` (feat)
2. **Task 2: Frontend login page + auth context + route protection** - `2634c4c` (feat)

**Plan metadata:** _(docs commit follows)_

## Files Created/Modified

- `src/session_manager.py` - create_access_token, verify_token using pyjwt HS256
- `src/services/auth_service.py` - In-memory user store, Argon2 hashing via pwdlib, seed_admin_user
- `src/services/__init__.py` - Empty package init
- `src/api/auth.py` - APIRouter prefix=/api/auth: POST login, GET me, POST logout with httpOnly cookie
- `src/api/__init__.py` - Empty package init
- `src/dependencies.py` - get_current_user Depends() extracts user from cookie, raises 401 if invalid
- `src/main.py` - Include auth router, seed admin on startup, add /api/protected test route
- `frontend/contexts/auth-context.tsx` - AuthProvider with user state, login/logout, /api/auth/me check on mount
- `frontend/app/login/page.tsx` - Email/password form, Tailwind card, error display, redirect on success/already-authenticated
- `frontend/app/layout.tsx` - Wrap children with AuthProvider
- `frontend/app/page.tsx` - Protected home page showing email, logout button, redirect to /login if unauthenticated
- `frontend/app/api/[...path]/route.ts` - Fix: proxy now prepends api/ prefix when forwarding to backend

## Decisions Made

- **httpOnly cookie over Authorization header:** Cookie survives page refresh without JS storage. samesite=lax prevents CSRF for most cases. secure=False for local dev (should be True with HTTPS).
- **In-memory user store:** No database needed for Phase 1. seed_admin_user called on startup from ADMIN_EMAIL/ADMIN_PASSWORD env vars. State resets on restart (acceptable for single-admin platform in Phase 1).
- **Proxy api/ prefix fix:** The Next.js route at `app/api/[...path]` receives `path=["auth","login"]` (without "api"), but backend routes are prefixed `/api/`. Fixed by prepending `api/` in the proxy before forwarding.
- **pwdlib PasswordHash.recommended():** Automatically selects Argon2 as the recommended algorithm. Future-proof if recommendation changes.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Proxy route was stripping /api prefix from forwarded requests**

- **Found during:** Task 2 verification (Docker Compose full auth flow)
- **Issue:** Next.js routes `/api/auth/login` to `app/api/[...path]` handler with `path=["auth","login"]`. Proxy was building `http://backend:8000/auth/login` but backend expects `/api/auth/login`.
- **Fix:** Changed proxy to build `${BACKEND_URL}/api/${path}` instead of `${BACKEND_URL}/${path}`
- **Files modified:** `frontend/app/api/[...path]/route.ts`
- **Verification:** `curl http://localhost:3000/api/auth/login` returned 200 with valid credentials
- **Committed in:** 2634c4c (Task 2 commit)

---

**Total deviations:** 1 auto-fixed (Rule 1 - Bug)
**Impact on plan:** Bug was pre-existing in Phase 1 skeleton (never tested with real routes). Fix required for any API call to work through the frontend proxy.

## Issues Encountered

- Backend initially returned "Invalid credentials" in Docker because .env `ADMIN_PASSWORD=changeme123` differs from local test password `secret123`. Not an issue — correct behavior.

## User Setup Required

None — admin credentials already configured in `.env` (`ADMIN_EMAIL`, `ADMIN_PASSWORD`).

## Next Phase Readiness

- Auth foundation complete. All Phase 2+ endpoints can use `Depends(get_current_user)` for protection.
- Login/logout/me flow tested end-to-end via Docker Compose.
- Proxy routing confirmed working for all `/api/*` paths.
- In-memory store will need replacement with DB-backed user store if multi-user support added.

---
*Phase: 01-foundation*
*Completed: 2026-03-14*
