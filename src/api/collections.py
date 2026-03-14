"""Collection CRUD endpoints — create, list, delete named document groups."""

import structlog
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from dependencies import get_current_user, get_collection_service

logger = structlog.get_logger()

router = APIRouter(prefix="/api/collections", tags=["collections"])


class CreateCollectionRequest(BaseModel):
    name: str


@router.post("")
async def create_collection(
    body: CreateCollectionRequest,
    current_user: dict = Depends(get_current_user),
):
    """Create a new named collection."""
    collection_service = get_collection_service()
    coll = collection_service.create_collection(
        owner=current_user["id"], name=body.name
    )
    return {
        "collection_id": coll.collection_id,
        "name": coll.name,
        "created_at": coll.created_at,
    }


@router.get("")
async def list_collections(
    current_user: dict = Depends(get_current_user),
):
    """List all collections for the current user."""
    collection_service = get_collection_service()
    collections = collection_service.list_collections(owner=current_user["id"])
    return [
        {
            "collection_id": c.collection_id,
            "name": c.name,
            "created_at": c.created_at,
        }
        for c in collections
    ]


@router.delete("/{collection_id}")
async def delete_collection(
    collection_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Delete a collection and unassign all its documents."""
    collection_service = get_collection_service()
    deleted = await collection_service.delete_collection(
        owner=current_user["id"], collection_id=collection_id
    )
    if not deleted:
        raise HTTPException(status_code=404, detail="Collection not found")
    return {"deleted": True}
