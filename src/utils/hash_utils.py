"""SHA-256 file hash for content-based deduplication."""

import hashlib
import base64


def hash_id(file_path: str, length: int = 24) -> str:
    """
    Compute SHA-256 hash of file content, URL-safe base64 encoded, truncated.

    Streams the file in 1MB chunks to avoid loading the entire file into memory.

    Args:
        file_path: Path to the file to hash.
        length: Number of base64url characters to return (default 24).

    Returns:
        URL-safe base64 string (no padding), truncated to `length` characters.
    """
    h = hashlib.sha256()
    with open(file_path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    digest = base64.urlsafe_b64encode(h.digest()).rstrip(b"=").decode()
    return digest[:length] if length else digest
