import structlog
from config.settings import EMBED_MODEL, INDEX_NAME

logger = structlog.get_logger()


class SearchService:
    def __init__(self, opensearch_client, openai_client):
        self.opensearch = opensearch_client
        self.openai = openai_client

    async def embed_query(self, query: str) -> list[float]:
        resp = await self.openai.embeddings.create(model=EMBED_MODEL, input=query)
        return resp.data[0].embedding

    async def search_chunks(
        self,
        query_vector,
        owner,
        k=10,
        collection=None,
        mimetype=None,
        date_from=None,
        date_to=None,
    ):
        filters = [{"term": {"owner": owner}}]
        if collection:
            filters.append({"term": {"collection": collection}})
        if mimetype:
            filters.append({"term": {"mimetype": mimetype}})
        if date_from or date_to:
            date_range = {}
            if date_from:
                date_range["gte"] = date_from
            if date_to:
                date_range["lte"] = date_to
            filters.append({"range": {"indexed_time": date_range}})

        body = {
            "size": k,
            "query": {
                "bool": {
                    "must": [
                        {
                            "knn": {
                                "chunk_embedding": {
                                    "vector": query_vector,
                                    "k": k,
                                }
                            }
                        }
                    ],
                    "filter": filters,
                }
            },
            "_source": [
                "document_id",
                "filename",
                "mimetype",
                "page",
                "text",
                "collection",
                "indexed_time",
            ],
        }
        result = await self.opensearch.search(index=INDEX_NAME, body=body)
        hits = result["hits"]["hits"]
        logger.info("search_chunks completed", owner=owner, k=k, hits=len(hits))
        return [{**hit["_source"], "score": hit["_score"]} for hit in hits]
