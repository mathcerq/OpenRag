import os
from dotenv import load_dotenv

load_dotenv()

# OpenSearch settings
OPENSEARCH_HOST = os.getenv("OPENSEARCH_HOST", "opensearch")
OPENSEARCH_PORT = int(os.getenv("OPENSEARCH_PORT", "9200"))
OPENSEARCH_USERNAME = os.getenv("OPENSEARCH_USERNAME", "admin")
OPENSEARCH_PASSWORD = os.getenv("OPENSEARCH_PASSWORD", "")

# Application secrets
SESSION_SECRET = os.getenv("SESSION_SECRET", "")

# Admin credentials
ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "admin@localhost")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "")

# Frontend config
FRONTEND_PORT = int(os.getenv("FRONTEND_PORT", "3000"))

# Logging
LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO")

# OpenAI (Phase 2+)
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")

# Docling settings
DOCLING_SERVE_URL = os.getenv("DOCLING_SERVE_URL", "http://docling-serve:5001")

# Upload limits
MAX_FILE_SIZE_MB = int(os.getenv("MAX_FILE_SIZE_MB", "100"))

# Embedding settings (hardcoded for v1)
EMBED_MODEL = "text-embedding-3-small"
EMBED_DIMENSIONS = 1536

# OpenSearch index
INDEX_NAME = os.getenv("OPENSEARCH_INDEX_NAME", "openrag-documents")

# Task concurrency
MAX_WORKERS = int(os.getenv("MAX_WORKERS", "4"))

# Fail fast on missing required settings
_missing = []

if not SESSION_SECRET:
    _missing.append("SESSION_SECRET")

if not OPENSEARCH_PASSWORD:
    _missing.append("OPENSEARCH_PASSWORD")

if not ADMIN_PASSWORD:
    _missing.append("ADMIN_PASSWORD")

if _missing:
    raise RuntimeError(
        f"Missing required environment variables: {', '.join(_missing)}. "
        "Please set them in your .env file or environment."
    )
