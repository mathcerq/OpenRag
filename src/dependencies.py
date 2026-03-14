"""FastAPI dependencies — reusable Depends() helpers."""

from fastapi import HTTPException, Request

from config.settings import SESSION_SECRET
from session_manager import verify_token

COOKIE_NAME = "auth_token"


def get_current_user(request: Request) -> dict:
    """Extract and verify JWT from cookie. Raises 401 if missing or invalid."""
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")

    payload = verify_token(token, SESSION_SECRET)
    if not payload:
        raise HTTPException(status_code=401, detail="Invalid or expired session")

    return {"id": payload["sub"], "email": payload["email"]}
