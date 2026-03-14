"""Auth endpoints — login, me, logout."""

import structlog
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel

from config.settings import SESSION_SECRET
from services.auth_service import find_user_by_email, verify_password
from session_manager import create_access_token, verify_token

logger = structlog.get_logger()

router = APIRouter(prefix="/api/auth", tags=["auth"])

COOKIE_NAME = "auth_token"
COOKIE_MAX_AGE = 60 * 60 * 24 * 7  # 7 days in seconds


class LoginRequest(BaseModel):
    email: str
    password: str


@router.post("/login")
async def login(body: LoginRequest, response: Response):
    """Authenticate user and set httpOnly JWT cookie."""
    user = find_user_by_email(body.email)
    if not user or not verify_password(body.password, user["hashed_password"]):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    token = create_access_token(
        user_id=user["id"],
        email=user["email"],
        secret=SESSION_SECRET,
    )

    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        httponly=True,
        max_age=COOKIE_MAX_AGE,
        samesite="lax",
        secure=False,  # Set to True in production with HTTPS
    )

    logger.info("User authenticated", email=user["email"])
    return {"status": "authenticated", "user": {"email": user["email"], "role": user["role"]}}


@router.get("/me")
async def me(request: Request):
    """Return current user from JWT cookie, or 401."""
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")

    payload = verify_token(token, SESSION_SECRET)
    if not payload:
        raise HTTPException(status_code=401, detail="Invalid or expired session")

    return {"email": payload["email"], "id": payload["sub"]}


@router.post("/logout")
async def logout(response: Response):
    """Clear auth cookie."""
    response.delete_cookie(key=COOKIE_NAME, samesite="lax")
    return {"status": "logged_out"}
