"""Core document processing pipeline: hash -> dedup -> docling -> embed -> index."""

import structlog
from datetime import datetime, timezone

from config.settings import INDEX_NAME, EMBED_MODEL
from utils.hash_utils import hash_id
from utils.docling_client import convert_file, DoclingUnavailableError
from utils.document_processing import (
    extract_relevant,
    process_text_file,
    chunk_texts_for_embeddings,
    is_text_file,
    is_image_file,
)

logger = structlog.get_logger()


class DocumentService:
    """Orchestrates the full document ingestion pipeline."""

    def __init__(self, opensearch_client, openai_client, docling_http_client):
        self.opensearch = opensearch_client
        self.openai = openai_client
        self.docling_http = docling_http_client

    async def process_upload_file(
        self,
        original_filename: str,
        tmp_path: str,
        owner_user_id: str,
    ) -> dict:
        """
        Run the full ingestion pipeline for a single file.

        Steps:
          1. Compute SHA-256 hash (content identity).
          2. Dedup check against OpenSearch by hash ID.
          3. Parse via docling-serve (or paragraph-split for text files).
          4. Generate OpenAI embeddings (token-batched).
          5. Index each chunk in OpenSearch with vector field.

        Args:
            original_filename: The user-visible filename (used for logging and indexing).
            tmp_path: Absolute path to the temp file on disk.
            owner_user_id: The user ID to store as chunk owner.

        Returns:
            Dict with ``status`` ("indexed" | "unchanged" | "empty") and ``document_id``.
        """
        # Step 1: Hash
        file_hash = hash_id(tmp_path)
        log = logger.bind(filename=original_filename, document_id=file_hash)
        log.info("Hash computed", hash=file_hash)

        # Step 2: Dedup — check if any chunk with this document_id already exists
        dedup_check = await self.opensearch.search(
            index=INDEX_NAME,
            body={"size": 0, "query": {"term": {"document_id": file_hash}}},
        )
        if dedup_check["hits"]["total"]["value"] > 0:
            log.info("Document already indexed, skipping")
            return {"status": "unchanged", "document_id": file_hash}

        # Step 3: Parse
        if is_text_file(original_filename):
            slim_doc = process_text_file(tmp_path)
            log.info("Text file processed without docling", chunks=len(slim_doc["chunks"]))
        else:
            do_ocr = True  # Always enable OCR — handles scanned PDFs and images
            log.info("Sending to docling-serve", do_ocr=do_ocr)
            full_doc = await convert_file(
                tmp_path, httpx_client=self.docling_http, do_ocr=do_ocr
            )
            slim_doc = extract_relevant(full_doc)
            log.info("Docling conversion complete", chunks=len(slim_doc["chunks"]))

        # Step 4: Extract texts
        texts = [c["text"] for c in slim_doc["chunks"] if c.get("text", "").strip()]
        if not texts:
            log.info("No text content found, skipping indexing")
            return {"status": "empty", "document_id": file_hash}

        # Step 5: Embed (token-safe batching)
        text_batches = chunk_texts_for_embeddings(texts)
        log.info("Generating embeddings", batches=len(text_batches), chunks=len(texts))

        embeddings = []
        for batch in text_batches:
            resp = await self.openai.embeddings.create(model=EMBED_MODEL, input=batch)
            embeddings.extend([d.embedding for d in resp.data])

        log.info("Embeddings generated", count=len(embeddings))

        # Step 6: Index chunks
        # Only index chunks that had non-empty text (aligned with texts list)
        indexable_chunks = [c for c in slim_doc["chunks"] if c.get("text", "").strip()]
        indexed_count = 0
        for i, (chunk, vect) in enumerate(zip(indexable_chunks, embeddings)):
            chunk_doc = {
                "document_id": file_hash,
                "filename": original_filename,
                "mimetype": slim_doc.get("mimetype", "application/octet-stream"),
                "page": chunk["page"],
                "text": chunk["text"],
                "chunk_embedding": vect,
                "embedding_model": EMBED_MODEL,
                "indexed_time": datetime.now(timezone.utc).isoformat(),
                "owner": owner_user_id,
            }
            await self.opensearch.index(
                index=INDEX_NAME,
                id=f"{file_hash}_{i}",
                body=chunk_doc,
            )
            indexed_count += 1

        log.info("Document indexed", chunks_indexed=indexed_count)
        return {
            "status": "indexed",
            "document_id": file_hash,
            "chunks": indexed_count,
        }

    # ------------------------------------------------------------------
    # Document management (Phase 3)
    # ------------------------------------------------------------------

    async def get_document_chunks(self, owner: str, document_id: str) -> list[dict] | None:
        """Return all text chunks for a document, sorted by page."""
        result = await self.opensearch.search(
            index=INDEX_NAME,
            body={
                "size": 200,
                "query": {
                    "bool": {
                        "must": [
                            {"term": {"document_id": document_id}},
                            {"term": {"owner": owner}},
                        ]
                    }
                },
                "sort": [{"page": "asc"}],
                "_source": ["page", "text", "filename", "mimetype", "collection", "indexed_time"],
            },
        )
        hits = result["hits"]["hits"]
        if not hits:
            return None
        return [hit["_source"] for hit in hits]

    async def list_documents(self, owner: str) -> list[dict]:
        """List all documents for a user via terms aggregation on document_id.

        Returns a list of dicts with document_id, filename, mimetype,
        collection, indexed_time, and chunk_count.
        """
        result = await self.opensearch.search(
            index=INDEX_NAME,
            body={
                "size": 0,
                "query": {"term": {"owner": owner}},
                "aggs": {
                    "documents": {
                        "terms": {"field": "document_id", "size": 10000},
                        "aggs": {
                            "doc_info": {
                                "top_hits": {
                                    "size": 1,
                                    "_source": [
                                        "filename",
                                        "mimetype",
                                        "collection",
                                        "indexed_time",
                                    ],
                                }
                            }
                        },
                    }
                },
            },
        )

        documents = []
        for bucket in result["aggregations"]["documents"]["buckets"]:
            hit = bucket["doc_info"]["hits"]["hits"][0]["_source"]
            documents.append(
                {
                    "document_id": bucket["key"],
                    "filename": hit.get("filename", ""),
                    "mimetype": hit.get("mimetype", ""),
                    "collection": hit.get("collection"),
                    "indexed_time": hit.get("indexed_time", ""),
                    "chunk_count": bucket["doc_count"],
                }
            )

        logger.info("Documents listed", owner=owner, count=len(documents))
        return documents

    async def delete_document(self, owner: str, document_id: str) -> dict | None:
        """Delete all chunks for a document. Returns None if not found/not owned."""
        # Verify ownership
        check = await self.opensearch.search(
            index=INDEX_NAME,
            body={
                "size": 1,
                "query": {
                    "bool": {
                        "must": [
                            {"term": {"document_id": document_id}},
                            {"term": {"owner": owner}},
                        ]
                    }
                },
            },
        )
        if check["hits"]["total"]["value"] == 0:
            return None

        result = await self.opensearch.delete_by_query(
            index=INDEX_NAME,
            body={
                "query": {
                    "bool": {
                        "must": [
                            {"term": {"document_id": document_id}},
                            {"term": {"owner": owner}},
                        ]
                    }
                }
            },
        )

        deleted = result.get("deleted", 0)
        logger.info(
            "Document deleted",
            document_id=document_id,
            owner=owner,
            deleted_chunks=deleted,
        )
        return {"document_id": document_id, "deleted_chunks": deleted}

    async def move_document_to_collection(
        self, owner: str, document_id: str, collection_id: str | None
    ) -> dict | None:
        """Move a document to a collection (or unassign if collection_id is None).

        Returns None if document not found or not owned.
        """
        # Verify ownership
        check = await self.opensearch.search(
            index=INDEX_NAME,
            body={
                "size": 1,
                "query": {
                    "bool": {
                        "must": [
                            {"term": {"document_id": document_id}},
                            {"term": {"owner": owner}},
                        ]
                    }
                },
            },
        )
        if check["hits"]["total"]["value"] == 0:
            return None

        script_source = (
            "ctx._source.collection = params.coll"
            if collection_id is not None
            else "ctx._source.collection = null"
        )
        script_params = {"coll": collection_id} if collection_id is not None else {}

        result = await self.opensearch.update_by_query(
            index=INDEX_NAME,
            body={
                "query": {
                    "bool": {
                        "must": [
                            {"term": {"document_id": document_id}},
                            {"term": {"owner": owner}},
                        ]
                    }
                },
                "script": {
                    "source": script_source,
                    "lang": "painless",
                    "params": script_params,
                },
            },
            conflicts="proceed",
        )

        updated = result.get("updated", 0)
        logger.info(
            "Document moved",
            document_id=document_id,
            collection=collection_id,
            owner=owner,
            updated_chunks=updated,
        )
        return {
            "document_id": document_id,
            "collection": collection_id,
            "updated_chunks": updated,
        }
