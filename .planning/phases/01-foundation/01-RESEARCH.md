# Phase 1: Foundation - Research

**Researched:** 2026-03-14
**Domain:** Docker Compose orchestration, FastAPI backend, Next.js frontend, email/password authentication
**Confidence:** HIGH (primary findings from reference codebase + official docs)

## Summary

Phase 1 establishes the infrastructure layer: all services starting with a single `docker-compose up`, configuration via `.env`, health checks on every service, and email/password login. The reference implementation at `_reference/` provides a nearly complete blueprint — FastAPI backend (Python 3.13, uv), Next.js 15 frontend (TypeScript), OpenSearch, and Docker Compose. The main delta is authentication: the reference uses Google OAuth exclusively. Phase 1 must replace this with email/password + JWT stored in an httpOnly cookie, which is a standard FastAPI pattern.

The architecture is: Next.js frontend proxies all API calls to the FastAPI backend via a catch-all `app/api/[...path]/route.ts` route. The backend handles auth, business logic, and OpenSearch queries. OpenSearch runs as a single-node instance. Docker Compose wires services together using `depends_on` with `condition: service_healthy`.

**Primary recommendation:** Fork the reference structure directly, swap Google OAuth for email/password auth using `pyjwt` + `pwdlib[argon2]`, and add `healthcheck` blocks to docker-compose.yml with `condition: service_healthy` on dependencies.

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| FastAPI | >=0.115.0 | Backend API framework | Reference uses it; async-first, automatic OpenAPI |
| uvicorn | >=0.35.0 | ASGI server | Reference standard; production-ready |
| pyjwt | >=2.8.0 | JWT creation and verification | Already in reference pyproject.toml |
| python-dotenv | >=1.0.0 | `.env` file loading | Already in reference; `load_dotenv()` called in settings.py |
| opensearch-py[async] | >=3.0.0 | OpenSearch client | Reference uses AsyncOpenSearch |
| structlog | >=25.4.0 | Structured logging | Reference uses it throughout |
| httpx | >=0.27.0 | Async HTTP client | Reference uses it for inter-service calls |
| Python | 3.13 | Runtime | Reference pinned to 3.13, uv-managed |

### New for Phase 1 (not in reference, needed for MGMT-04)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| pwdlib[argon2] | latest | Password hashing | FastAPI official docs recommend Argon2 via pwdlib |

### Frontend

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Next.js | ^15.5.9 | Frontend framework | Reference pinned; App Router |
| React | ^19.0.0 | UI library | Reference pinned |
| TypeScript | ^5 | Type safety | Reference uses it |
| Tailwind CSS | ^3.4.17 | Styling | Reference uses it |
| @tanstack/react-query | ^5.86.0 | Server state management | Reference uses it |
| zustand | ^5.0.8 | Client state | Reference uses it |
| react-hook-form | ^7.65.0 | Form handling | Reference uses it |
| sonner | ^2.0.6 | Toast notifications | Reference uses it |

### Infrastructure

| Tool | Version | Purpose | Why Standard |
|------|---------|---------|--------------|
| Docker Compose | v2 | Service orchestration | Requirement INFRA-01 |
| OpenSearch | 3.0.0 (dashboards) | Search + vector store | Reference uses langflowai/openrag-opensearch image |
| node | 20.20.0-slim | Frontend base image | Reference Dockerfile.frontend |
| python | 3.13-slim | Backend base image | Reference Dockerfile.backend |
| uv | latest | Python package manager | Reference uses uv sync |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| pwdlib[argon2] | passlib[bcrypt] | passlib is older, argon2 is more modern; FastAPI official docs now show pwdlib |
| httpOnly cookie for JWT | Bearer token in header | Cookie is better for browser apps; reference already uses cookie pattern (`auth_token`) |
| Single-stage Dockerfile | Multi-stage | Multi-stage (reference) produces smaller images |

### Installation (backend additions for Phase 1)

```bash
uv add "pwdlib[argon2]"
```

## Architecture Patterns

### Recommended Project Structure

The reference structure should be copied directly. Key paths for Phase 1:

```
docker-compose.yml          # Service orchestration with healthchecks
.env                        # Runtime config (copied from .env.example)
.env.example                # Template committed to repo

src/
├── main.py                 # FastAPI app, routes, startup lifecycle
├── config/
│   └── settings.py         # os.getenv() calls, AppClients init
├── api/
│   └── auth.py             # Auth endpoints (login, me, logout)
├── services/
│   └── auth_service.py     # Email/password auth logic (NEW - replaces OAuth)
├── session_manager.py      # JWT creation/verification, User dataclass
└── dependencies.py         # FastAPI Depends() for get_current_user

frontend/
├── app/
│   ├── api/[...path]/route.ts  # Proxy to backend (all API calls)
│   ├── login/page.tsx          # Login form with email + password
│   └── layout.tsx              # Auth-gate wrapper
├── contexts/
│   └── auth-context.tsx        # Auth state (isAuthenticated, login, logout)
└── next.config.ts              # OPENRAG_BACKEND_HOST env var for proxy
```

### Pattern 1: Docker Compose Health Checks with Dependency Ordering

**What:** Each service declares a `healthcheck`, and dependent services use `condition: service_healthy`.
**When to use:** Every service startup dependency in this project.

```yaml
# Source: https://docs.docker.com/compose/how-tos/startup-order/
services:
  opensearch:
    image: langflowai/openrag-opensearch:${OPENRAG_VERSION:-latest}
    healthcheck:
      test: ["CMD-SHELL", "curl -sk -u admin:${OPENSEARCH_PASSWORD} https://localhost:9200/_cluster/health | grep -q '\"status\":\"green\"\\|\"status\":\"yellow\"'"]
      interval: 10s
      timeout: 10s
      retries: 10
      start_period: 60s

  openrag-backend:
    depends_on:
      opensearch:
        condition: service_healthy
    healthcheck:
      test: ["CMD-SHELL", "curl -sf http://localhost:8000/health || exit 1"]
      interval: 10s
      timeout: 5s
      retries: 5
      start_period: 30s

  openrag-frontend:
    depends_on:
      openrag-backend:
        condition: service_healthy
    healthcheck:
      test: ["CMD-SHELL", "curl -sf http://localhost:3000 || exit 1"]
      interval: 10s
      timeout: 5s
      retries: 5
      start_period: 30s
```

**Key insight:** OpenSearch takes 30-60s to initialize; `start_period` must be generous.

### Pattern 2: FastAPI Email/Password Auth with httpOnly JWT Cookie

**What:** POST /api/auth/login accepts JSON `{email, password}`, verifies against a user store, returns a JWT in an httpOnly cookie. The reference already uses this exact cookie name (`auth_token`).
**When to use:** MGMT-04 requirement — local email/password login.

```python
# Source: https://fastapi.tiangolo.com/tutorial/security/oauth2-jwt/
# adapted to match reference pattern in src/api/auth.py

from pwdlib import PasswordHash
import jwt
from datetime import datetime, timedelta, timezone

password_hash = PasswordHash.recommended()  # Uses Argon2

def verify_password(plain: str, hashed: str) -> bool:
    return password_hash.verify(plain, hashed)

def get_password_hash(plain: str) -> str:
    return password_hash.hash(plain)

def create_access_token(user_id: str, email: str, secret: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "email": email,
        "exp": now + timedelta(days=7),
        "iat": now,
    }
    return jwt.encode(payload, secret, algorithm="HS256")
```

```python
# Login endpoint - returns JWT in httpOnly cookie
@router.post("/login")
async def login(body: LoginBody):
    user = await get_user_by_email(body.email)
    if not user or not verify_password(body.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    token = create_access_token(user.id, user.email, SECRET_KEY)
    response = JSONResponse({"status": "authenticated"})
    response.set_cookie(
        key="auth_token",
        value=token,
        httponly=True,
        secure=False,       # True in production with HTTPS
        samesite="lax",
        max_age=7 * 24 * 60 * 60,
    )
    return response
```

### Pattern 3: User Storage for Phase 1

**What:** Phase 1 needs a user store. The reference uses OpenSearch for all persistence — keep that pattern for consistency. Store a single admin user seeded from `.env` vars.
**When to use:** Phase 1 only needs 1-2 users (admin seeded from env).

```python
# Seed admin user at startup from env vars
ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "admin@localhost")
ADMIN_PASSWORD_HASH = os.getenv("ADMIN_PASSWORD_HASH")  # pre-hashed, or
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD")  # raw (hashed at startup)
```

Store in OpenSearch `users` index or as an in-memory dict for Phase 1. In-memory is simpler for Phase 1, persisted in env vars.

### Pattern 4: Next.js Proxy Route (Already Established)

The reference already has `frontend/app/api/[...path]/route.ts` that proxies all requests to the backend using `process.env.OPENRAG_BACKEND_HOST`. The auth cookie is forwarded automatically since the proxy passes cookies. No change needed here.

### Pattern 5: Environment Configuration

The reference uses a flat `.env` file loaded by `python-dotenv` in the backend and by `dotenv` in `next.config.ts`. All service-to-service addresses use Docker Compose service names.

```bash
# .env pattern (backend reads with os.getenv, frontend via next.config.ts)
OPENAI_API_KEY=sk-...          # Required for LLM features (Phase 2+)
OPENSEARCH_PASSWORD=Admin@123  # Must be complex (min 8 chars, upper+lower+digit+special)
SESSION_SECRET=<random-hex>    # JWT signing secret - generate with: openssl rand -hex 32
ADMIN_EMAIL=admin@example.com  # Seeded admin user
ADMIN_PASSWORD=<password>      # Seeded admin password
FRONTEND_PORT=3000
```

### Anti-Patterns to Avoid

- **Hard-coding service hostnames:** Always use Docker Compose service names as hostnames (e.g., `opensearch`, `openrag-backend`), never `localhost` inside containers.
- **Missing `start_period` on slow services:** OpenSearch takes 30-60s; without `start_period`, health checks fail immediately.
- **Storing plaintext passwords in env:** Hash admin password at startup using `get_password_hash()`, never log or store plaintext.
- **Using `depends_on` without `condition: service_healthy`:** Plain `depends_on` only waits for container start, not readiness.
- **SESSION_SECRET with a weak default:** The reference has `"your-secret-key-change-in-production"` as a default — Phase 1 must require this to be set.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Password hashing | Custom bcrypt/sha256 | `pwdlib[argon2]` | Argon2 is memory-hard; timing attack prevention built in |
| JWT creation/verification | Custom token logic | `pyjwt` (already in project) | Handles expiration, signing, audience correctly |
| Service startup ordering | Shell sleep loops | `depends_on` + `condition: service_healthy` | Official Compose feature; deterministic readiness |
| Health check HTTP calls in containers | Custom scripts | `curl -sf` in healthcheck test | curl is in the base images; simple and universal |
| Frontend API proxy | Custom Next.js middleware | Existing `[...path]/route.ts` pattern | Reference already has it; battle-tested pattern |
| Frontend form state | Custom form hooks | `react-hook-form` (already in reference) | Handles validation, errors, submission state |

**Key insight:** The reference already solves most infrastructure problems. Phase 1 should copy the pattern, not reinvent it.

## Common Pitfalls

### Pitfall 1: OpenSearch Password Complexity Requirements

**What goes wrong:** Docker starts OpenSearch, the container exits with an error about password complexity, the health check never passes, and all dependent services fail to start.
**Why it happens:** OpenSearch requires passwords with at least 8 characters including uppercase, lowercase, digit, and special character.
**How to avoid:** Validate `OPENSEARCH_PASSWORD` format in a startup script or document clearly in `.env.example`. Default example: `Admin@1234`.
**Warning signs:** OpenSearch container exits quickly; `docker logs os` shows "weak password" error.

### Pitfall 2: curl Not Available in Container Image

**What goes wrong:** Health check test uses `curl` but the slim base image doesn't have it; Docker marks the container as unhealthy immediately.
**Why it happens:** `python:3.13-slim` and `node:20-slim` don't include curl by default.
**How to avoid:** The reference Dockerfile.backend explicitly installs `curl` in the runtime stage. The frontend Dockerfile.frontend uses `node:20.20.0-slim` which also needs curl. Add to Dockerfile: `RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*`.
**Warning signs:** Health check immediately fails, container status is `unhealthy` from the start.

### Pitfall 3: JWT Cookie Not Forwarded by Next.js Proxy

**What goes wrong:** User logs in (cookie set), but subsequent API calls return 401 because the proxy strips cookies.
**Why it happens:** Next.js API routes don't automatically forward all headers/cookies unless explicitly done.
**How to avoid:** The reference `[...path]/route.ts` must copy `Cookie` header from the incoming request to the backend request. Verify this in the proxy implementation.
**Warning signs:** Login succeeds, but `/api/auth/me` returns 401.

### Pitfall 4: OpenSearch SSL Self-Signed Cert

**What goes wrong:** Backend cannot connect to OpenSearch; `SSL certificate verify failed` errors in logs.
**Why it happens:** The OpenSearch Docker image uses a self-signed cert by default.
**How to avoid:** Use `verify_certs=False` and `ssl_assert_fingerprint=None` in the AsyncOpenSearch client (reference already does this). Never use `https://localhost:9200` from outside the container — use the internal hostname.
**Warning signs:** Backend fails to initialize; logs show SSL errors connecting to OpenSearch.

### Pitfall 5: In-Memory User Store Lost on Restart

**What goes wrong:** Admin user disappears when the backend restarts; no one can log in.
**Why it happens:** Phase 1 uses an in-memory user dict seeded from env vars. If not re-seeded at startup, users are gone.
**How to avoid:** Seed the admin user in the FastAPI `startup` event handler from env vars every time, not just first run. Or use OpenSearch for persistence (recommended if startup logic exists anyway).
**Warning signs:** Login works until restart; then 401 on all credentials.

### Pitfall 6: Frontend Auth Context Not Wrapping Pages Correctly

**What goes wrong:** Login page redirects but auth state is wrong; `isAuthenticated` never becomes true.
**Why it happens:** Auth context reads from `/api/auth/me` — if the proxy isn't forwarding cookies, this always returns unauthenticated.
**How to avoid:** Test the full flow: login -> cookie set -> `/api/auth/me` via proxy -> auth state updated.
**Warning signs:** Infinite redirect loop on login page.

## Code Examples

### Health Check Endpoint (FastAPI)

```python
# Source: reference src/main.py:1000
# Simple liveness probe - already exists in reference
async def health_check(request: Request):
    """Liveness: service is online."""
    return JSONResponse({"status": "ok"}, status_code=200)

# Mount at:
app.add_api_route("/health", health_check, methods=["GET"])
```

### Email/Password Login Endpoint

```python
# Source: adapted from https://fastapi.tiangolo.com/tutorial/security/oauth2-jwt/
# Matches reference cookie pattern (src/api/auth.py:78-84)

from pydantic import BaseModel, EmailStr
from pwdlib import PasswordHash

password_hash = PasswordHash.recommended()

class LoginRequest(BaseModel):
    email: str
    password: str

@router.post("/login")
async def login(body: LoginRequest):
    user = await find_user_by_email(body.email)
    if not user or not password_hash.verify(body.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid email or password")

    token = create_jwt(user.id, user.email, SECRET_KEY)
    response = JSONResponse({"status": "authenticated", "user": {"email": user.email}})
    response.set_cookie(
        key="auth_token",
        value=token,
        httponly=True,
        secure=False,
        samesite="lax",
        max_age=7 * 24 * 60 * 60,
    )
    return response
```

### JWT Verification (matches reference pattern)

```python
# Source: reference src/session_manager.py:216
# Phase 1 uses HS256 (symmetric) - simpler than reference RS256

import jwt

def verify_token(token: str, secret: str) -> dict | None:
    try:
        return jwt.decode(token, secret, algorithms=["HS256"])
    except jwt.ExpiredSignatureError:
        return None
    except jwt.InvalidTokenError:
        return None
```

### Docker Compose healthcheck (OpenSearch)

```yaml
# Source: https://docs.docker.com/compose/how-tos/startup-order/
opensearch:
  image: langflowai/openrag-opensearch:${OPENRAG_VERSION:-latest}
  healthcheck:
    test: ["CMD-SHELL", "curl -sk -u ${OPENSEARCH_USERNAME:-admin}:${OPENSEARCH_PASSWORD} https://localhost:9200/_cluster/health | grep -qE '\"status\":\"(green|yellow)\"'"]
    interval: 15s
    timeout: 10s
    retries: 10
    start_period: 60s
```

### Seeding Admin User at Startup

```python
# Source: pattern from reference src/main.py startup lifecycle

@app.on_event("startup")
async def startup_event():
    # Seed admin user from environment
    admin_email = os.getenv("ADMIN_EMAIL")
    admin_password = os.getenv("ADMIN_PASSWORD")
    if admin_email and admin_password:
        hashed = password_hash.hash(admin_password)
        users_store[admin_email] = {
            "id": "admin",
            "email": admin_email,
            "hashed_password": hashed,
        }
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| passlib[bcrypt] for hashing | pwdlib[argon2] | FastAPI docs updated ~2024 | Argon2 is more secure; pwdlib is the new recommendation |
| `depends_on: [service]` (list form) | `depends_on: service: condition: service_healthy` | Docker Compose v2 | Deterministic readiness vs. just container start |
| Python 3.11 + pip | Python 3.13 + uv | Reference uses 3.13 with uv.lock | Faster installs, locked dependencies |
| OAuth2 only (reference) | Email/password + JWT cookie (Phase 1) | Phase 1 requirement | Simpler for on-premise; no external OAuth provider needed |

**Deprecated/outdated:**
- `@app.on_event("startup")`: FastAPI now recommends lifespan context manager. The reference still uses `on_event` — acceptable for Phase 1, flag for later refactor.
- `passlib`: No longer the recommended password hashing library in FastAPI official docs.

## Open Questions

1. **User persistence: in-memory vs OpenSearch**
   - What we know: Reference uses OpenSearch for all data; in-memory is simpler for Phase 1
   - What's unclear: If OpenSearch init fails, in-memory still works; if using OpenSearch, need OpenSearch to be healthy before login works
   - Recommendation: Use in-memory dict seeded from env vars for Phase 1 (faster, simpler). Plan to migrate to OpenSearch persistence in a later phase.

2. **SESSION_SECRET / JWT signing key**
   - What we know: Reference defaults to a weak placeholder string; HS256 symmetric signing is appropriate for Phase 1
   - What's unclear: Should we generate it automatically or require it?
   - Recommendation: Require it in `.env`, fail fast at startup if not set. Add generation command to README: `openssl rand -hex 32`.

3. **Frontend login form: shadcn/ui components vs custom**
   - What we know: Reference has full shadcn/ui setup (radix-ui components); reference login page is Google OAuth only
   - What's unclear: How complex the login form needs to be for Phase 1
   - Recommendation: Use `react-hook-form` + existing shadcn/ui `Button`, `Input`, `Label` components (already in reference). Simple email + password form.

4. **OpenSearch image: reference custom image vs official**
   - What we know: Reference uses `langflowai/openrag-opensearch:latest` (custom image with security setup script)
   - What's unclear: Whether this image is publicly accessible or if we should use `opensearchproject/opensearch:2.x`
   - Recommendation: Start with `opensearchproject/opensearch:2.19.0` (official) if the custom image is not accessible. The security setup script in the reference handles OIDC config which is not needed in Phase 1.

## Sources

### Primary (HIGH confidence)

- Reference codebase `_reference/` - direct code inspection of docker-compose.yml, src/main.py, src/config/settings.py, src/api/auth.py, src/session_manager.py, src/services/auth_service.py, src/dependencies.py, Dockerfile.backend, Dockerfile.frontend, frontend/package.json, frontend/next.config.ts
- `_reference/pyproject.toml` - authoritative Python dependency list
- `_reference/.env.example` - authoritative environment variable documentation
- https://fastapi.tiangolo.com/tutorial/security/oauth2-jwt/ - official FastAPI JWT tutorial (fetched)
- https://docs.docker.com/compose/how-tos/startup-order/ - official Docker Compose healthcheck docs (fetched)

### Secondary (MEDIUM confidence)

- WebSearch: FastAPI email/password authentication JWT httponly cookie 2025 - confirmed pwdlib/argon2 recommendation aligns with official docs
- WebSearch: Docker Compose healthcheck service dependency 2025 - confirmed `condition: service_healthy` syntax aligns with official docs

### Tertiary (LOW confidence)

- None — all critical claims verified against reference code or official documentation.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - verified against reference pyproject.toml and package.json
- Architecture: HIGH - verified against reference source code structure
- Docker Compose patterns: HIGH - verified against official Docker docs
- Email/password auth: HIGH - verified against official FastAPI docs + matches reference JWT cookie pattern
- Pitfalls: MEDIUM - derived from code analysis and official docs; some from general knowledge
- User storage approach: MEDIUM - recommendation is pragmatic, not from official source

**Research date:** 2026-03-14
**Valid until:** 2026-04-14 (stable stack; FastAPI, Next.js, Docker Compose patterns are stable)
