import uvicorn
import structlog
from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware

from config.settings import LOG_LEVEL, ADMIN_EMAIL, ADMIN_PASSWORD, INDEX_NAME
from api.ask import router as ask_router
from api.auth import router as auth_router
from api.collections import router as collections_router
from api.documents import router as documents_router
from api.images import router as images_router
from api.search import router as search_router
from api.settings import router as settings_router
from api.stats import router as stats_router
from api.tasks import router as tasks_router
from dependencies import get_current_user, get_opensearch_client
from services.auth_service import seed_admin_user
from utils.embeddings import init_index

logger = structlog.get_logger()

app = FastAPI(
    title="OpenRAG Backend",
    description="Plataforma de busca inteligente de documentos com RAG",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include routers
app.include_router(ask_router)
app.include_router(auth_router)
app.include_router(collections_router)
app.include_router(documents_router)
app.include_router(images_router)
app.include_router(search_router)
app.include_router(settings_router)
app.include_router(stats_router)
app.include_router(tasks_router)


@app.on_event("startup")
async def startup_event():
    """Seed admin user and initialize OpenSearch index on startup."""
    seed_admin_user(ADMIN_EMAIL, ADMIN_PASSWORD)

    opensearch_client = get_opensearch_client()
    await init_index(opensearch_client, INDEX_NAME)
    logger.info("OpenSearch index initialized", index=INDEX_NAME)

    # Ensure extra field mappings exist (idempotent — safe for existing indexes)
    await opensearch_client.indices.put_mapping(
        index=INDEX_NAME,
        body={
            "properties": {
                "collection": {"type": "keyword"},
                "chunk_type": {"type": "keyword"},
                "image_path": {"type": "keyword"},
                "image_category": {"type": "keyword"},
                "entities": {
                    "type": "nested",
                    "properties": {
                        "name": {"type": "keyword"},
                        "type": {"type": "keyword"},
                        "normalized": {"type": "keyword"},
                    },
                },
                "related_documents": {"type": "keyword"},
            }
        },
    )
    logger.info("Field mappings ensured", index=INDEX_NAME)

    logger.info("OpenRAG backend started")


@app.get("/")
async def root():
    return {"service": "openrag-backend", "status": "running"}


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.get("/api/protected")
async def protected(current_user: dict = Depends(get_current_user)):
    """Test protected route — requires valid auth cookie."""
    return {"message": "Access granted", "user": current_user}


if __name__ == "__main__":
    host = "0.0.0.0"
    port = 8000
    logger.info("Starting OpenRAG backend", host=host, port=port, log_level=LOG_LEVEL)
    uvicorn.run(app, host=host, port=port, log_level=LOG_LEVEL.lower())
