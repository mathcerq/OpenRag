"""Image serving and listing endpoints."""

import os
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse

from dependencies import get_current_user, get_document_service

router = APIRouter(prefix="/api/images", tags=["images"])

IMAGES_DIR = Path(os.getenv("IMAGES_DIR", "/app/data/images"))


@router.get("/{document_id}")
async def list_document_images(
    document_id: str,
    current_user: dict = Depends(get_current_user),
):
    """List all images extracted from a document."""
    doc_service = get_document_service()
    images = await doc_service.get_document_images(
        owner=current_user["id"], document_id=document_id
    )
    return images


@router.get("/{document_id}/{filename}")
async def get_image_file(
    document_id: str,
    filename: str,
    current_user: dict = Depends(get_current_user),
):
    """Serve an extracted image file."""
    # Validate ownership
    doc_service = get_document_service()
    images = await doc_service.get_document_images(
        owner=current_user["id"], document_id=document_id
    )
    if not images:
        raise HTTPException(status_code=404, detail="Documento nao encontrado ou sem imagens.")

    # Serve file
    img_path = IMAGES_DIR / document_id / filename
    if not img_path.exists() or not img_path.is_file():
        raise HTTPException(status_code=404, detail="Imagem nao encontrada.")

    # Determine media type from extension
    ext = img_path.suffix.lower()
    media_types = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".gif": "image/gif",
        ".tiff": "image/tiff",
        ".tif": "image/tiff",
        ".bmp": "image/bmp",
        ".webp": "image/webp",
    }
    media_type = media_types.get(ext, "application/octet-stream")

    return FileResponse(img_path, media_type=media_type)
