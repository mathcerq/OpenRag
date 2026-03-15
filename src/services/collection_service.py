"""Collection store with JSON file persistence and OpenSearch sync."""

import json
import os
from pathlib import Path

import structlog

from config.settings import INDEX_NAME
from models.collections import Collection

logger = structlog.get_logger()

COLLECTIONS_PATH = Path(os.getenv("COLLECTIONS_PATH", "/app/data/collections.json"))


class CollectionService:
    """Manages named collections with JSON file persistence.

    When a collection is deleted, all documents assigned to it are unassigned
    via an OpenSearch update_by_query (sets collection field to null).
    """

    def __init__(self, opensearch_client):
        self.opensearch = opensearch_client
        # owner -> collection_id -> Collection
        self._store: dict[str, dict[str, Collection]] = {}
        self._load()

    def _load(self):
        """Load collections from JSON file."""
        if not COLLECTIONS_PATH.exists():
            return
        try:
            data = json.loads(COLLECTIONS_PATH.read_text())
            for owner, colls in data.items():
                self._store[owner] = {}
                for cid, cdata in colls.items():
                    self._store[owner][cid] = Collection(
                        collection_id=cdata["collection_id"],
                        name=cdata["name"],
                        owner=cdata["owner"],
                        created_at=cdata["created_at"],
                    )
            logger.info("Collections loaded", owners=len(data), total=sum(len(v) for v in self._store.values()))
        except Exception as exc:
            logger.warning("Failed to load collections", error=str(exc))

    def _save(self):
        """Persist collections to JSON file."""
        try:
            COLLECTIONS_PATH.parent.mkdir(parents=True, exist_ok=True)
            data = {}
            for owner, colls in self._store.items():
                data[owner] = {
                    cid: {
                        "collection_id": c.collection_id,
                        "name": c.name,
                        "owner": c.owner,
                        "created_at": c.created_at,
                    }
                    for cid, c in colls.items()
                }
            COLLECTIONS_PATH.write_text(json.dumps(data, indent=2))
        except Exception as exc:
            logger.warning("Failed to save collections", error=str(exc))

    def create_collection(self, owner: str, name: str) -> Collection:
        """Create a new collection for the given owner."""
        coll = Collection(name=name, owner=owner)
        self._store.setdefault(owner, {})[coll.collection_id] = coll
        self._save()
        logger.info(
            "Collection created",
            collection_id=coll.collection_id,
            name=name,
            owner=owner,
        )
        return coll

    def list_collections(self, owner: str) -> list[Collection]:
        """Return all collections for the given owner."""
        return list(self._store.get(owner, {}).values())

    def get_collection(self, owner: str, collection_id: str) -> Collection | None:
        """Lookup a single collection by owner and ID."""
        return self._store.get(owner, {}).get(collection_id)

    async def delete_collection(self, owner: str, collection_id: str) -> bool:
        """Delete a collection and unassign all its documents.

        Returns True if found and deleted, False if not found.
        """
        owner_store = self._store.get(owner, {})
        if collection_id not in owner_store:
            return False

        updated = await self.unassign_collection_documents(owner, collection_id)
        del owner_store[collection_id]
        self._save()
        logger.info(
            "Collection deleted",
            collection_id=collection_id,
            owner=owner,
            unassigned_chunks=updated,
        )
        return True

    async def unassign_collection_documents(
        self, owner: str, collection_id: str
    ) -> int:
        """Set collection=null on all chunks belonging to a deleted collection."""
        result = await self.opensearch.update_by_query(
            index=INDEX_NAME,
            body={
                "query": {
                    "bool": {
                        "must": [
                            {"term": {"owner": owner}},
                            {"term": {"collection": collection_id}},
                        ]
                    }
                },
                "script": {
                    "source": "ctx._source.collection = null",
                    "lang": "painless",
                },
            },
            conflicts="proceed",
        )
        return result.get("updated", 0)
