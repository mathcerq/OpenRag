from fastapi import APIRouter, Depends
from dependencies import get_current_user, get_search_service
from models.search import SearchRequest, SearchResult

router = APIRouter(prefix="/api", tags=["search"])


@router.post("/search", response_model=list[SearchResult])
async def search_documents(
    body: SearchRequest,
    current_user: dict = Depends(get_current_user),
):
    search_service = get_search_service()
    query_vector = await search_service.embed_query(body.query)
    results = await search_service.search_with_graph(
        query_vector=query_vector,
        owner=current_user["id"],
        k=body.k,
        collection=body.collection,
        mimetype=body.mimetype,
        date_from=body.date_from,
        date_to=body.date_to,
    )
    return results
