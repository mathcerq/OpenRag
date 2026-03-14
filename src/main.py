import uvicorn
import structlog
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config.settings import LOG_LEVEL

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


@app.get("/")
async def root():
    return {"service": "openrag-backend", "status": "running"}


@app.get("/health")
async def health():
    return {"status": "ok"}


if __name__ == "__main__":
    host = "0.0.0.0"
    port = 8000
    logger.info("Starting OpenRAG backend", host=host, port=port, log_level=LOG_LEVEL)
    uvicorn.run(app, host=host, port=port, log_level=LOG_LEVEL.lower())
