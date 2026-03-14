"""JWT session management — create and verify access tokens."""

from datetime import datetime, timedelta, timezone

import jwt


def create_access_token(user_id: str, email: str, secret: str) -> str:
    """Create a signed JWT with 7-day expiry."""
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "email": email,
        "iat": now,
        "exp": now + timedelta(days=7),
    }
    return jwt.encode(payload, secret, algorithm="HS256")


def verify_token(token: str, secret: str) -> dict | None:
    """Decode and return JWT payload, or None if invalid/expired."""
    try:
        return jwt.decode(token, secret, algorithms=["HS256"])
    except (jwt.ExpiredSignatureError, jwt.InvalidTokenError):
        return None
