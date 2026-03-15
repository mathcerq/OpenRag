"""Dashboard statistics endpoint."""

from fastapi import APIRouter, Depends
from dependencies import get_current_user, get_opensearch_client, get_collection_service, get_llm_config_service
from config.settings import INDEX_NAME

router = APIRouter(prefix="/api/stats", tags=["stats"])


@router.get("")
async def get_stats(current_user: dict = Depends(get_current_user)):
    """Return dashboard statistics for the current user."""
    os_client = get_opensearch_client()

    result = await os_client.search(
        index=INDEX_NAME,
        body={
            "size": 0,
            "query": {"term": {"owner": current_user["id"]}},
            "aggs": {
                "doc_count": {
                    "cardinality": {"field": "document_id"}
                },
                "collections_used": {
                    "cardinality": {"field": "collection"}
                },
                "mimetypes": {
                    "terms": {"field": "mimetype", "size": 20}
                },
                "recent": {
                    "top_hits": {
                        "size": 5,
                        "sort": [{"indexed_time": "desc"}],
                        "_source": ["document_id", "filename", "indexed_time", "mimetype"],
                    }
                },
            },
        },
    )

    aggs = result["aggregations"]
    total_chunks = result["hits"]["total"]["value"]
    total_documents = aggs["doc_count"]["value"]

    # Get collection count from service
    coll_service = get_collection_service()
    collections = coll_service.list_collections(owner=current_user["id"])

    # Get provider count
    llm_service = get_llm_config_service()
    providers = llm_service.list_providers()

    # Deduplicate recent documents
    seen = set()
    recent = []
    for hit in aggs["recent"]["hits"]["hits"]:
        src = hit["_source"]
        if src["document_id"] not in seen:
            seen.add(src["document_id"])
            recent.append(src)

    # Mimetype breakdown
    mimetypes = {b["key"]: b["doc_count"] for b in aggs["mimetypes"]["buckets"]}

    return {
        "total_documents": total_documents,
        "total_chunks": total_chunks,
        "total_collections": len(collections),
        "total_providers": len(providers),
        "mimetypes": mimetypes,
        "recent_documents": recent,
    }
