"""Auth service — in-memory user store, password hashing, user lookup."""

import structlog
from pwdlib import PasswordHash

logger = structlog.get_logger()

_password_hash = PasswordHash.recommended()

# In-memory user store keyed by email (lower-cased)
_users: dict[str, dict] = {}


def seed_admin_user(email: str, password: str) -> None:
    """Hash password and store admin user. Called once at startup."""
    key = email.lower()
    hashed = _password_hash.hash(password)
    _users[key] = {
        "id": "admin",
        "email": key,
        "hashed_password": hashed,
        "role": "admin",
    }
    logger.info("Admin user seeded", email=key)


def find_user_by_email(email: str) -> dict | None:
    """Return user dict or None if not found."""
    return _users.get(email.lower())


def verify_password(plain: str, hashed: str) -> bool:
    """Verify plain password against stored hash."""
    try:
        return _password_hash.verify(plain, hashed)
    except Exception:
        return False
