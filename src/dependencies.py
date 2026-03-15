"""FastAPI dependencies — reusable Depends() helpers and singleton factories."""

import httpx
from fastapi import HTTPException, Request
from openai import AsyncOpenAI
from opensearchpy import AsyncOpenSearch

from config.settings import (
    SESSION_SECRET,
    OPENSEARCH_HOST,
    OPENSEARCH_PORT,
    OPENSEARCH_USERNAME,
    OPENSEARCH_PASSWORD,
    OPENAI_API_KEY,
)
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


# ---------------------------------------------------------------------------
# Singleton instances (lazy-initialized, module-level)
# ---------------------------------------------------------------------------

_opensearch_client: AsyncOpenSearch | None = None
_openai_client: AsyncOpenAI | None = None
_docling_http_client: httpx.AsyncClient | None = None
_task_service = None
_document_service = None
_collection_service = None
_search_service = None
_llm_config_service = None


def get_opensearch_client() -> AsyncOpenSearch:
    """Return a singleton AsyncOpenSearch client."""
    global _opensearch_client
    if _opensearch_client is None:
        _opensearch_client = AsyncOpenSearch(
            hosts=[{"host": OPENSEARCH_HOST, "port": OPENSEARCH_PORT}],
            http_auth=(OPENSEARCH_USERNAME, OPENSEARCH_PASSWORD) if OPENSEARCH_PASSWORD else None,
            use_ssl=False,
            verify_certs=False,
        )
    return _opensearch_client


def get_openai_client() -> AsyncOpenAI:
    """Return an AsyncOpenAI client using the UI-configured key (embed service) or .env fallback."""
    global _openai_client
    api_key = _resolve_openai_key()
    # Recreate client if key changed (e.g., user added key via UI after startup)
    if _openai_client is not None and api_key and _openai_client.api_key != api_key:
        _openai_client = AsyncOpenAI(api_key=api_key)
    if _openai_client is None:
        _openai_client = AsyncOpenAI(api_key=api_key or "sk-placeholder")
    return _openai_client


def _resolve_openai_key() -> str:
    """Resolve OpenAI API key: prefer UI-configured provider, fallback to .env."""
    try:
        svc = get_llm_config_service()
        # Check embed service mapping first, then chat
        for service_name in ("embed", "chat", "classify"):
            provider, _ = svc.get_provider_for_service(service_name)
            if provider and provider.provider_type == "openai" and provider.api_key:
                return provider.api_key
        # Check any openai provider
        for p_dict in svc.list_providers():
            provider = svc.get_provider(p_dict["provider_id"])
            if provider and provider.provider_type == "openai" and provider.api_key:
                return provider.api_key
    except Exception:
        pass
    return OPENAI_API_KEY


def get_docling_http_client() -> httpx.AsyncClient:
    """Return a singleton httpx.AsyncClient configured for docling-serve."""
    global _docling_http_client
    if _docling_http_client is None:
        _docling_http_client = httpx.AsyncClient(timeout=300.0)
    return _docling_http_client


def get_task_service():
    """Return the singleton TaskService instance."""
    global _task_service
    if _task_service is None:
        from services.task_service import TaskService
        _task_service = TaskService()
    return _task_service


def get_document_service():
    """Return the DocumentService instance (refreshes OpenAI client on each call)."""
    global _document_service
    if _document_service is None:
        from services.document_service import DocumentService
        _document_service = DocumentService(
            opensearch_client=get_opensearch_client(),
            openai_client=get_openai_client(),
            docling_http_client=get_docling_http_client(),
        )
    else:
        _document_service.openai = get_openai_client()
    return _document_service


def get_collection_service():
    """Return the singleton CollectionService instance."""
    global _collection_service
    if _collection_service is None:
        from services.collection_service import CollectionService
        _collection_service = CollectionService(
            opensearch_client=get_opensearch_client(),
        )
    return _collection_service


def get_llm_config_service():
    """Return the singleton LLMConfigService instance."""
    global _llm_config_service
    if _llm_config_service is None:
        from services.llm_config_service import LLMConfigService
        _llm_config_service = LLMConfigService()
    return _llm_config_service


def get_search_service():
    """Return the singleton SearchService instance (refreshes OpenAI client on each call)."""
    global _search_service
    if _search_service is None:
        from services.search_service import SearchService
        _search_service = SearchService(
            opensearch_client=get_opensearch_client(),
            openai_client=get_openai_client(),
        )
    else:
        _search_service.openai = get_openai_client()
    return _search_service
