import uvicorn
import structlog
from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware

from config.settings import LOG_LEVEL, ADMIN_EMAIL, ADMIN_PASSWORD
from api.auth import router as auth_router
from dependencies import get_current_user
from services.auth_service import seed_admin_user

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
app.include_router(auth_router)


@app.on_event("startup")
async def startup_event():
    """Seed admin user on startup."""
    seed_admin_user(ADMIN_EMAIL, ADMIN_PASSWORD)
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
