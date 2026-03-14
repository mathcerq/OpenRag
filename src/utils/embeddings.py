"""OpenSearch kNN index body and initialization helper."""

INDEX_BODY = {
    "settings": {
        "index": {"knn": True},
        "number_of_shards": 1,
        "number_of_replicas": 0,
    },
    "mappings": {
        "properties": {
            "document_id": {"type": "keyword"},
            "filename": {"type": "keyword"},
            "mimetype": {"type": "keyword"},
            "page": {"type": "integer"},
            "text": {"type": "text"},
            "chunk_embedding": {
                "type": "knn_vector",
                "dimension": 1536,
                "method": {
                    "name": "disk_ann",
                    "engine": "jvector",
                    "space_type": "l2",
                    "parameters": {"ef_construction": 100, "m": 16},
                },
            },
            "embedding_model": {"type": "keyword"},
            "indexed_time": {"type": "date"},
            "owner": {"type": "keyword"},
        }
    },
}


async def init_index(opensearch_client, index_name: str) -> None:
    """
    Create the OpenSearch kNN index if it does not already exist.

    Uses ignore=400 to silently skip creation if the index exists (idempotent).

    Args:
        opensearch_client: AsyncOpenSearch client instance.
        index_name: Name of the index to create.
    """
    await opensearch_client.indices.create(index=index_name, body=INDEX_BODY, ignore=400)
