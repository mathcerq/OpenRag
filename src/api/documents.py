"""Document upload, listing, deletion, and collection assignment endpoints."""

import os
import tempfile

import structlog
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from config.settings import MAX_FILE_SIZE_MB
from dependencies import get_current_user, get_document_service, get_task_service
from utils.docling_client import DoclingUnavailableError

logger = structlog.get_logger()

router = APIRouter(prefix="/api/documents", tags=["documents"])


@router.post("/upload")
async def upload_single(
    file: UploadFile = File(...),
    current_user: dict = Depends(get_current_user),
):
    """
    Upload a single document and process it synchronously.

    Returns 201 if indexed, 200 if duplicate (unchanged) or empty.
    """
    document_service = get_document_service()
    max_bytes = MAX_FILE_SIZE_MB * 1024 * 1024

    # Stream to temp file while enforcing size limit
    ext = os.path.splitext(file.filename or "")[1] or ""
    tmp_fd, tmp_path = tempfile.mkstemp(suffix=ext)
    os.close(tmp_fd)

    try:
        total_bytes = 0
        with open(tmp_path, "wb") as tmp_file:
            while True:
                chunk = await file.read(1024 * 1024)  # 1MB chunks
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > max_bytes:
                    return JSONResponse(
                        status_code=413,
                        content={"detail": f"File exceeds {MAX_FILE_SIZE_MB}MB limit"},
                    )
                tmp_file.write(chunk)

        logger.info(
            "Single upload received",
            filename=file.filename,
            size_bytes=total_bytes,
            user_id=current_user["id"],
        )

        result = await document_service.process_upload_file(
            original_filename=file.filename,
            tmp_path=tmp_path,
            owner_user_id=current_user["id"],
        )

        status_code = 201 if result["status"] == "indexed" else 200
        return JSONResponse(status_code=status_code, content=result)

    except DoclingUnavailableError as exc:
        return JSONResponse(status_code=503, content={"detail": str(exc)})
    except Exception as exc:
        # Detect OpenAI auth errors by class name (avoid hard import of openai here)
        if "AuthenticationError" in type(exc).__name__:
            return JSONResponse(
                status_code=502,
                content={"detail": "OpenAI API key is invalid or missing"},
            )
        raise
    finally:
        try:
            if os.path.exists(tmp_path):
                os.unlink(tmp_path)
        except OSError:
            pass


@router.post("/upload/batch")
async def upload_batch(
    files: list[UploadFile] = File(...),
    current_user: dict = Depends(get_current_user),
):
    """
    Upload multiple documents as a background task.

    Returns 202 immediately with a task_id. Poll GET /api/tasks/{task_id} for status.
    """
    task_service = get_task_service()
    document_service = get_document_service()

    if not files:
        return JSONResponse(
            status_code=422,
            content={"detail": "At least one file is required"},
        )
    if len(files) > 20:
        return JSONResponse(
            status_code=422,
            content={"detail": "Maximum 20 files per batch"},
        )

    max_bytes = MAX_FILE_SIZE_MB * 1024 * 1024
    file_infos = []

    for upload_file in files:
        ext = os.path.splitext(upload_file.filename or "")[1] or ""
        tmp_fd, tmp_path = tempfile.mkstemp(suffix=ext)
        os.close(tmp_fd)

        total_bytes = 0
        with open(tmp_path, "wb") as tmp_file:
            while True:
                chunk = await upload_file.read(1024 * 1024)
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > max_bytes:
                    # Clean up already-written temp files
                    try:
                        os.unlink(tmp_path)
                    except OSError:
                        pass
                    for info in file_infos:
                        try:
                            os.unlink(info["tmp_path"])
                        except OSError:
                            pass
                    return JSONResponse(
                        status_code=413,
                        content={
                            "detail": f"File '{upload_file.filename}' exceeds {MAX_FILE_SIZE_MB}MB limit"
                        },
                    )
                tmp_file.write(chunk)

        file_infos.append(
            {"tmp_path": tmp_path, "original_filename": upload_file.filename}
        )

    logger.info(
        "Batch upload received",
        file_count=len(file_infos),
        user_id=current_user["id"],
    )

    task_id = await task_service.create_upload_task(
        user_id=current_user["id"],
        file_infos=file_infos,
        document_service=document_service,
    )

    # NOTE: temp files are cleaned up by TaskService after processing completes.
    return JSONResponse(
        status_code=202,
        content={"task_id": task_id, "total_files": len(file_infos)},
    )


# ------------------------------------------------------------------
# Document management (Phase 3)
# ------------------------------------------------------------------


class MoveDocumentRequest(BaseModel):
    collection_id: str | None = None


class UpdateChunkRequest(BaseModel):
    text: str


@router.get("")
async def list_documents(
    current_user: dict = Depends(get_current_user),
):
    """List all documents for the current user (via OpenSearch aggregation)."""
    document_service = get_document_service()
    documents = await document_service.list_documents(owner=current_user["id"])
    return documents


@router.get("/{document_id}/chunks")
async def get_document_chunks(
    document_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Return all text chunks for a specific document (for preview)."""
    document_service = get_document_service()
    chunks = await document_service.get_document_chunks(
        owner=current_user["id"], document_id=document_id
    )
    if chunks is None:
        raise HTTPException(status_code=404, detail="Document not found")
    return chunks


@router.delete("/{document_id}")
async def delete_document(
    document_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Delete a document and all its chunks from OpenSearch."""
    document_service = get_document_service()
    result = await document_service.delete_document(
        owner=current_user["id"], document_id=document_id
    )
    if result is None:
        raise HTTPException(status_code=404, detail="Document not found")
    return result


@router.get("/{document_id}/entities")
async def get_document_entities(
    document_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Return extracted entities for a specific document."""
    document_service = get_document_service()
    chunks = await document_service.get_document_chunks(
        owner=current_user["id"], document_id=document_id
    )
    if chunks is None:
        raise HTTPException(status_code=404, detail="Document not found")
    # Get entities from first chunk (all chunks share the same entities)
    entities = chunks[0].get("entities", []) if chunks else []
    return entities


@router.get("/{document_id}/related")
async def get_related_documents(
    document_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Return documents related to this one via shared entities."""
    document_service = get_document_service()
    chunks = await document_service.get_document_chunks(
        owner=current_user["id"], document_id=document_id
    )
    if chunks is None:
        raise HTTPException(status_code=404, detail="Document not found")
    related_ids = chunks[0].get("related_documents", []) if chunks else []
    if not related_ids:
        return []
    # Fetch document info for related docs
    all_docs = await document_service.list_documents(owner=current_user["id"])
    related = [d for d in all_docs if d["document_id"] in related_ids]
    return related


@router.get("/graph/data")
async def get_knowledge_graph(
    collection: str | None = None,
    current_user: dict = Depends(get_current_user),
):
    """Return knowledge graph data (nodes + links) for visualization."""
    document_service = get_document_service()
    return await document_service.get_knowledge_graph(
        owner=current_user["id"], collection=collection
    )


@router.post("/graph/reindex")
async def reindex_entities(
    current_user: dict = Depends(get_current_user),
):
    """Re-extract entities for all documents (admin tool)."""
    document_service = get_document_service()
    result = await document_service.reindex_entities(owner=current_user["id"])
    return result


@router.put("/chunks/{chunk_id}")
async def update_chunk_text(
    chunk_id: str,
    body: UpdateChunkRequest,
    current_user: dict = Depends(get_current_user),
):
    """Update a chunk's text and re-generate its embedding."""
    if not body.text.strip():
        raise HTTPException(status_code=422, detail="Text cannot be empty")
    document_service = get_document_service()
    result = await document_service.update_chunk_text(
        owner=current_user["id"], chunk_id=chunk_id, new_text=body.text
    )
    if result is None:
        raise HTTPException(status_code=404, detail="Chunk not found")
    return result


@router.patch("/{document_id}/collection")
async def move_document_to_collection(
    document_id: str,
    body: MoveDocumentRequest,
    current_user: dict = Depends(get_current_user),
):
    """Assign or unassign a document to a collection."""
    document_service = get_document_service()
    result = await document_service.move_document_to_collection(
        owner=current_user["id"],
        document_id=document_id,
        collection_id=body.collection_id,
    )
    if result is None:
        raise HTTPException(status_code=404, detail="Document not found")
    return result
