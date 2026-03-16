"""Core document processing pipeline: hash -> dedup -> docling -> embed -> index."""

import base64
import os
import structlog
from datetime import datetime, timezone
from pathlib import Path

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
from dependencies import get_llm_config_service
from services.entity_service import extract_entities

logger = structlog.get_logger()

IMAGES_DIR = Path(os.getenv("IMAGES_DIR", "/app/data/images"))


class DocumentService:
    """Orchestrates the full document ingestion pipeline."""

    def __init__(self, opensearch_client, openai_client, docling_http_client):
        self.opensearch = opensearch_client
        self.openai = openai_client
        self.docling_http = docling_http_client

    async def process_upload_file(  # noqa: C901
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

        # Step 6.5: Extract entities and detect relationships
        await self._extract_and_link_entities(
            document_id=file_hash,
            texts=texts,
            owner=owner_user_id,
            log=log,
        )

        # Step 7: Extract and process images
        pictures = slim_doc.get("pictures", [])
        images_saved = 0
        if pictures:
            images_saved = await self._process_images(
                pictures=pictures,
                document_id=file_hash,
                filename=original_filename,
                mimetype=slim_doc.get("mimetype", "application/octet-stream"),
                owner=owner_user_id,
                base_chunk_index=indexed_count,
                pdf_path=tmp_path if not is_text_file(original_filename) else None,
                log=log,
            )

        total_indexed = indexed_count + images_saved
        log.info("Document fully indexed", text_chunks=indexed_count, images=images_saved)
        return {
            "status": "indexed",
            "document_id": file_hash,
            "chunks": total_indexed,
            "images": images_saved,
        }

    # ------------------------------------------------------------------
    # Entity extraction and relationship detection (GraphRAG)
    # ------------------------------------------------------------------

    async def _extract_and_link_entities(
        self, document_id: str, texts: list[str], owner: str, log
    ) -> None:
        """Extract entities from document text and link to related documents."""
        combined_text = "\n\n".join(texts)
        entities = await extract_entities(self.openai, combined_text)
        if not entities:
            log.info("No entities extracted")
            return

        log.info("Entities extracted", count=len(entities))

        # Update all chunks of this document with entities
        await self.opensearch.update_by_query(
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
                    "source": "ctx._source.entities = params.entities",
                    "lang": "painless",
                    "params": {"entities": entities},
                },
            },
            refresh=True,
        )

        # Find related documents sharing entities
        normalized_names = list({e["normalized"] for e in entities})
        await self._detect_relationships(document_id, normalized_names, owner, log)

    async def _detect_relationships(
        self, document_id: str, entity_names: list[str], owner: str, log
    ) -> None:
        """Find other documents sharing entities and update related_documents.

        Uses both exact matching and token-based fuzzy matching to catch
        variations like 'claro' vs 'claro s. a.' or 'anatel' vs 'anaiel'.
        """
        if not entity_names:
            return

        # Generate match tokens: first significant word of each entity (3+ chars)
        tokens = set()
        for name in entity_names:
            for word in name.split():
                clean = word.strip(".,;:()/-").lower()
                if len(clean) >= 3 and not clean.isdigit():
                    tokens.add(clean)

        # Build should clauses: exact match OR token-based match
        should_clauses = []
        # Exact match on normalized names
        should_clauses.append({
            "nested": {
                "path": "entities",
                "query": {
                    "terms": {"entities.normalized": entity_names[:100]}
                },
            }
        })
        # Token-based fuzzy: match any significant word from entity names
        for token in list(tokens)[:50]:
            should_clauses.append({
                "nested": {
                    "path": "entities",
                    "query": {
                        "wildcard": {"entities.normalized": f"*{token}*"}
                    },
                }
            })

        result = await self.opensearch.search(
            index=INDEX_NAME,
            body={
                "size": 0,
                "query": {
                    "bool": {
                        "must": [{"term": {"owner": owner}}],
                        "should": should_clauses,
                        "minimum_should_match": 1,
                        "must_not": [{"term": {"document_id": document_id}}],
                    }
                },
                "aggs": {
                    "related_docs": {
                        "terms": {"field": "document_id", "size": 20}
                    }
                },
            },
        )

        related_ids = [
            b["key"]
            for b in result.get("aggregations", {})
            .get("related_docs", {})
            .get("buckets", [])
        ]

        if not related_ids:
            log.info("No related documents found")
            return

        log.info("Related documents found", count=len(related_ids), ids=related_ids[:5])

        # Update current document's chunks with related_documents
        await self.opensearch.update_by_query(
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
                    "source": "ctx._source.related_documents = params.related",
                    "lang": "painless",
                    "params": {"related": related_ids},
                },
            },
        )

        # Update related documents to include this document in their related list
        for rel_id in related_ids:
            await self.opensearch.update_by_query(
                index=INDEX_NAME,
                body={
                    "query": {
                        "bool": {
                            "must": [
                                {"term": {"document_id": rel_id}},
                                {"term": {"owner": owner}},
                            ]
                        }
                    },
                    "script": {
                        "source": (
                            "if (ctx._source.related_documents == null) {"
                            "  ctx._source.related_documents = [params.new_id];"
                            "} else if (!ctx._source.related_documents.contains(params.new_id)) {"
                            "  ctx._source.related_documents.add(params.new_id);"
                            "}"
                        ),
                        "lang": "painless",
                        "params": {"new_id": document_id},
                    },
                },
            )

        # Refresh index after all updates
        await self.opensearch.indices.refresh(index=INDEX_NAME)

    async def reindex_entities(self, owner: str) -> dict:
        """Re-extract entities for all documents belonging to owner."""
        documents = await self.list_documents(owner=owner)
        processed = 0
        for doc in documents:
            chunks = await self.get_document_chunks(owner=owner, document_id=doc["document_id"])
            if not chunks:
                continue
            texts = [c["text"] for c in chunks if c.get("text", "").strip()]
            if not texts:
                continue
            log = logger.bind(document_id=doc["document_id"], filename=doc["filename"])
            await self._extract_and_link_entities(
                document_id=doc["document_id"],
                texts=texts,
                owner=owner,
                log=log,
            )
            processed += 1
        return {"processed": processed, "total": len(documents)}

    # ------------------------------------------------------------------
    # Image extraction and processing
    # ------------------------------------------------------------------

    async def _process_images(
        self,
        pictures: list[dict],
        document_id: str,
        filename: str,
        mimetype: str,
        owner: str,
        base_chunk_index: int,
        pdf_path: str | None,
        log,
    ) -> int:
        """Save extracted images, describe with vision, embed, and index.

        Supports two modes:
        - base64 URI from Docling (image field populated)
        - bbox cropping from PDF via PyMuPDF (fallback when Docling returns image=None)
        """
        img_dir = IMAGES_DIR / document_id
        img_dir.mkdir(parents=True, exist_ok=True)

        # Check if we need PDF cropping (any picture without a URI)
        needs_crop = any(not pic.get("uri") for pic in pictures)
        pdf_doc = None
        if needs_crop and pdf_path:
            try:
                import pymupdf
                pdf_doc = pymupdf.open(pdf_path)
                log.info("PyMuPDF opened for image cropping", pages=len(pdf_doc))
            except Exception as e:
                log.warning("Failed to open PDF for cropping", error=str(e))

        saved = 0
        for pic in pictures:
            uri = pic.get("uri")
            img_bytes = None
            img_format = "png"

            if uri and uri.startswith("data:image/"):
                # Mode 1: Docling embedded base64
                try:
                    header, b64_data = uri.split(",", 1)
                    img_format = header.split("/")[1].split(";")[0]
                    img_bytes = base64.b64decode(b64_data)
                except Exception as e:
                    log.warning("Failed to decode base64 image", index=pic["index"], error=str(e))
                    continue
            elif pdf_doc and pic.get("bbox"):
                # Mode 2: Crop from PDF using bbox
                try:
                    bbox = pic["bbox"]
                    page_no = pic["page"]
                    page = pdf_doc[page_no - 1]  # 0-indexed

                    # Docling bbox is BOTTOMLEFT origin, PyMuPDF uses TOPLEFT
                    page_height = page.rect.height
                    # bbox: l=left, t=top(from bottom), r=right, b=bottom(from bottom)
                    clip = pymupdf.Rect(
                        bbox["l"],
                        page_height - bbox["t"],
                        bbox["r"],
                        page_height - bbox["b"],
                    )

                    # Render at 2x resolution for quality
                    mat = pymupdf.Matrix(2.0, 2.0)
                    pix = page.get_pixmap(matrix=mat, clip=clip)
                    img_bytes = pix.tobytes("png")
                    img_format = "png"
                    log.info("Cropped image from PDF", index=pic["index"], page=page_no,
                             bbox_size=f"{clip.width:.0f}x{clip.height:.0f}")
                except Exception as e:
                    log.warning("Failed to crop image from PDF", index=pic["index"], error=str(e))
                    continue
            else:
                continue

            # Save image file
            img_filename = f"img_{pic['index']}.{img_format}"
            img_path = img_dir / img_filename
            img_path.write_bytes(img_bytes)

            # Build data URI for vision API
            b64_for_vision = base64.b64encode(img_bytes).decode("ascii")
            data_uri = f"data:image/{img_format};base64,{b64_for_vision}"

            # Classify and describe image using vision model
            category, description = await self._classify_and_describe_image(data_uri, log)
            log.info("Image classified", index=pic["index"], category=category)

            # Check if this category is enabled in filters
            try:
                config_svc = get_llm_config_service()
                if not config_svc.is_image_category_enabled(category):
                    log.info("Image filtered out", index=pic["index"], category=category)
                    img_path.unlink(missing_ok=True)
                    continue
            except Exception:
                pass  # If config service unavailable, keep all images

            if not description:
                description = f"Imagem extraida da pagina {pic.get('page', '?')} de {filename}"

            # Embed the description
            resp = await self.openai.embeddings.create(
                model=EMBED_MODEL, input=[description]
            )
            embedding = resp.data[0].embedding

            # Index image chunk
            chunk_idx = base_chunk_index + saved
            chunk_doc = {
                "document_id": document_id,
                "filename": filename,
                "mimetype": mimetype,
                "page": pic.get("page"),
                "text": description,
                "chunk_type": "image",
                "image_category": category,
                "image_path": f"{document_id}/{img_filename}",
                "chunk_embedding": embedding,
                "embedding_model": EMBED_MODEL,
                "indexed_time": datetime.now(timezone.utc).isoformat(),
                "owner": owner,
            }
            await self.opensearch.index(
                index=INDEX_NAME,
                id=f"{document_id}_{chunk_idx}",
                body=chunk_doc,
            )
            saved += 1
            log.info("Image indexed", index=pic["index"], page=pic.get("page"), category=category, description_len=len(description))

        if pdf_doc:
            pdf_doc.close()

        return saved

    async def _classify_and_describe_image(self, data_uri: str, log) -> tuple[str, str]:
        """Use GPT-4o vision to classify and describe an image.

        Returns (category, description). Category is one of:
        mapa, foto, grafico, diagrama, tabela, logo, assinatura, carimbo, captura, outro
        """
        try:
            response = await self.openai.chat.completions.create(
                model="gpt-4o-mini",
                messages=[
                    {
                        "role": "user",
                        "content": [
                            {
                                "type": "text",
                                "text": (
                                    "Analise esta imagem e responda em EXATAMENTE duas linhas:\n"
                                    "LINHA 1: Apenas uma palavra com a categoria da imagem. "
                                    "Use SOMENTE uma destas: mapa, foto, grafico, diagrama, "
                                    "tabela, logo, assinatura, carimbo, captura, outro\n"
                                    "LINHA 2: Descricao detalhada em portugues incluindo "
                                    "os elementos visuais principais e qualquer texto visivel. "
                                    "Seja conciso mas informativo."
                                ),
                            },
                            {
                                "type": "image_url",
                                "image_url": {"url": data_uri},
                            },
                        ],
                    }
                ],
                max_tokens=500,
            )
            text = response.choices[0].message.content or ""
            lines = text.strip().split("\n", 1)
            category = lines[0].strip().lower().rstrip(".:,")
            valid_categories = {"mapa", "foto", "grafico", "diagrama", "tabela", "logo", "assinatura", "carimbo", "captura", "outro"}
            if category not in valid_categories:
                category = "outro"
            description = lines[1].strip() if len(lines) > 1 else text
            return category, description
        except Exception as e:
            log.warning("Vision classification failed", error=str(e))
            return "outro", ""

    async def get_document_images(self, owner: str, document_id: str) -> list[dict]:
        """Return all image chunks for a document."""
        result = await self.opensearch.search(
            index=INDEX_NAME,
            body={
                "size": 100,
                "query": {
                    "bool": {
                        "must": [
                            {"term": {"document_id": document_id}},
                            {"term": {"owner": owner}},
                            {"term": {"chunk_type": "image"}},
                        ]
                    }
                },
                "sort": [{"page": "asc"}],
                "_source": ["page", "text", "image_path", "filename", "indexed_time"],
            },
        )
        return [hit["_source"] for hit in result["hits"]["hits"]]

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
                "_source": ["page", "text", "filename", "mimetype", "collection", "indexed_time", "entities", "related_documents"],
            },
        )
        hits = result["hits"]["hits"]
        if not hits:
            return None
        return [{**hit["_source"], "chunk_id": hit["_id"]} for hit in hits]

    async def update_chunk_text(self, owner: str, chunk_id: str, new_text: str) -> dict | None:
        """Update a chunk's text and re-generate its embedding."""
        # Verify ownership
        try:
            doc = await self.opensearch.get(index=INDEX_NAME, id=chunk_id)
        except Exception:
            return None
        if doc["_source"].get("owner") != owner:
            return None

        # Re-embed the new text
        resp = await self.openai.embeddings.create(model=EMBED_MODEL, input=[new_text])
        new_embedding = resp.data[0].embedding

        # Update in OpenSearch
        await self.opensearch.update(
            index=INDEX_NAME,
            id=chunk_id,
            body={
                "doc": {
                    "text": new_text,
                    "chunk_embedding": new_embedding,
                }
            },
            refresh="wait_for",
        )
        return {"chunk_id": chunk_id, "updated": True}

    async def get_knowledge_graph(self, owner: str, collection: str | None = None) -> dict:
        """Build a knowledge graph with documents as nodes and shared entities as links.

        Returns {nodes: [...], links: [...]} suitable for react-force-graph.
        """
        # Fetch all documents with their entities
        filters = [{"term": {"owner": owner}}]
        if collection:
            filters.append({"term": {"collection": collection}})

        result = await self.opensearch.search(
            index=INDEX_NAME,
            body={
                "size": 0,
                "query": {"bool": {"filter": filters}},
                "aggs": {
                    "docs": {
                        "terms": {"field": "document_id", "size": 500},
                        "aggs": {
                            "info": {
                                "top_hits": {
                                    "size": 1,
                                    "_source": [
                                        "filename", "collection", "entities",
                                        "related_documents", "mimetype",
                                    ],
                                }
                            }
                        },
                    }
                },
            },
        )

        doc_nodes = []
        entity_nodes_map: dict[str, dict] = {}  # normalized -> {name, type}
        links = []
        doc_ids = set()

        for bucket in result["aggregations"]["docs"]["buckets"]:
            doc_id = bucket["key"]
            hit = bucket["info"]["hits"]["hits"][0]["_source"]
            filename = hit.get("filename", "?")
            coll = hit.get("collection")
            entities = hit.get("entities") or []
            related = hit.get("related_documents") or []

            doc_ids.add(doc_id)
            # Truncate filename for display
            short_name = filename[:40] + "..." if len(filename) > 40 else filename
            doc_nodes.append({
                "id": f"doc:{doc_id}",
                "label": short_name,
                "group": "document",
                "collection": coll,
                "document_id": doc_id,
                "full_filename": filename,
            })

            # Entity nodes + links to this document
            for ent in entities:
                ent_key = f"{ent['type']}:{ent['normalized']}"
                if ent_key not in entity_nodes_map:
                    entity_nodes_map[ent_key] = {
                        "id": f"ent:{ent_key}",
                        "label": ent["name"],
                        "group": ent["type"],
                    }
                links.append({
                    "source": f"doc:{doc_id}",
                    "target": f"ent:{ent_key}",
                })

            # Doc-to-doc links via related_documents
            for rel_id in related:
                if rel_id in doc_ids:
                    links.append({
                        "source": f"doc:{doc_id}",
                        "target": f"doc:{rel_id}",
                        "relationship": "related",
                    })

        nodes = doc_nodes + list(entity_nodes_map.values())
        return {"nodes": nodes, "links": links}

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
                            },
                            "image_count": {
                                "filter": {"term": {"chunk_type": "image"}}
                            },
                        },
                    }
                },
            },
        )

        documents = []
        for bucket in result["aggregations"]["documents"]["buckets"]:
            hit = bucket["doc_info"]["hits"]["hits"][0]["_source"]
            image_count = bucket.get("image_count", {}).get("doc_count", 0)
            documents.append(
                {
                    "document_id": bucket["key"],
                    "filename": hit.get("filename", ""),
                    "mimetype": hit.get("mimetype", ""),
                    "collection": hit.get("collection"),
                    "indexed_time": hit.get("indexed_time", ""),
                    "chunk_count": bucket["doc_count"],
                    "image_count": image_count,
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

        # Clean up image files
        img_dir = IMAGES_DIR / document_id
        if img_dir.exists():
            import shutil
            shutil.rmtree(img_dir, ignore_errors=True)
            logger.info("Image files deleted", document_id=document_id)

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
