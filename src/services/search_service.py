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

        # Fetch extra chunks to ensure enough unique documents after dedup
        fetch_size = k * 3
        body = {
            "size": fetch_size,
            "query": {
                "bool": {
                    "must": [
                        {
                            "knn": {
                                "chunk_embedding": {
                                    "vector": query_vector,
                                    "k": fetch_size,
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
                "chunk_type",
                "image_path",
                "entities",
                "related_documents",
            ],
        }
        result = await self.opensearch.search(index=INDEX_NAME, body=body)
        hits = result["hits"]["hits"]

        # Deduplicate: keep only the highest-scoring chunk per document
        seen: dict[str, dict] = {}
        for hit in hits:
            doc_id = hit["_source"]["document_id"]
            if doc_id not in seen:
                seen[doc_id] = {**hit["_source"], "score": hit["_score"]}

        deduped = sorted(seen.values(), key=lambda x: x["score"], reverse=True)[:k]
        logger.info("search_chunks completed", owner=owner, k=k, hits=len(hits), unique_docs=len(deduped))
        return deduped

    async def search_with_graph(
        self,
        query_vector,
        owner,
        k=10,
        collection=None,
        mimetype=None,
        date_from=None,
        date_to=None,
    ):
        """Search with graph expansion — enriches results with related documents."""
        # Step 1: Normal vector search
        direct_results = await self.search_chunks(
            query_vector=query_vector,
            owner=owner,
            k=k,
            collection=collection,
            mimetype=mimetype,
            date_from=date_from,
            date_to=date_to,
        )

        if not direct_results:
            return direct_results

        # Step 2: Collect related document IDs from top results
        direct_doc_ids = {r["document_id"] for r in direct_results}
        related_ids = set()
        for r in direct_results:
            for rid in r.get("related_documents") or []:
                if rid not in direct_doc_ids:
                    related_ids.add(rid)

        if not related_ids:
            # Add entities to results and return
            await self._enrich_with_entities(direct_results, owner)
            return direct_results

        # Step 3: Fetch best chunk from each related document
        graph_results = []
        for rel_id in list(related_ids)[:5]:  # limit to 5 expanded docs
            body = {
                "size": 1,
                "query": {
                    "bool": {
                        "must": [
                            {
                                "knn": {
                                    "chunk_embedding": {
                                        "vector": query_vector,
                                        "k": 1,
                                    }
                                }
                            }
                        ],
                        "filter": [
                            {"term": {"owner": owner}},
                            {"term": {"document_id": rel_id}},
                        ],
                    }
                },
                "_source": [
                    "document_id", "filename", "mimetype", "page", "text",
                    "collection", "indexed_time", "chunk_type", "image_path",
                    "entities", "related_documents",
                ],
            }
            try:
                result = await self.opensearch.search(index=INDEX_NAME, body=body)
                for hit in result["hits"]["hits"]:
                    entry = {**hit["_source"], "score": hit["_score"], "graph_expanded": True}
                    graph_results.append(entry)
            except Exception:
                continue

        # Step 4: Enrich direct results with entities
        await self._enrich_with_entities(direct_results, owner)

        # Combine: direct results first, then graph-expanded
        combined = direct_results + graph_results
        logger.info(
            "graph search completed",
            direct=len(direct_results),
            expanded=len(graph_results),
        )
        return combined

    async def _enrich_with_entities(self, results: list[dict], owner: str) -> None:
        """Add entities field to results from OpenSearch."""
        doc_ids = list({r["document_id"] for r in results})
        if not doc_ids:
            return

        # Fetch entities for all relevant documents in one query
        body = {
            "size": 1000,
            "query": {
                "bool": {
                    "must": [{"term": {"owner": owner}}],
                    "filter": [{"terms": {"document_id": doc_ids}}],
                }
            },
            "_source": ["document_id", "entities"],
        }
        try:
            result = await self.opensearch.search(index=INDEX_NAME, body=body)
            entities_by_doc: dict[str, list] = {}
            for hit in result["hits"]["hits"]:
                doc_id = hit["_source"]["document_id"]
                ents = hit["_source"].get("entities") or []
                if ents and doc_id not in entities_by_doc:
                    entities_by_doc[doc_id] = ents

            for r in results:
                r["entities"] = entities_by_doc.get(r["document_id"], [])
        except Exception:
            pass
