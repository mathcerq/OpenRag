"""In-memory collection store with OpenSearch sync for document unassignment."""

import structlog

from config.settings import INDEX_NAME
from models.collections import Collection

logger = structlog.get_logger()


class CollectionService:
    """Manages named collections with an in-memory store.

    When a collection is deleted, all documents assigned to it are unassigned
    via an OpenSearch update_by_query (sets collection field to null).
    """

    def __init__(self, opensearch_client):
        self.opensearch = opensearch_client
        # owner -> collection_id -> Collection
        self._store: dict[str, dict[str, Collection]] = {}

    def create_collection(self, owner: str, name: str) -> Collection:
        """Create a new collection for the given owner."""
        coll = Collection(name=name, owner=owner)
        self._store.setdefault(owner, {})[coll.collection_id] = coll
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
