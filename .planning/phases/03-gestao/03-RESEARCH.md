# Phase 3: Gestao - Research

**Researched:** 2026-03-14
**Domain:** Document collection management — in-memory collection store, OpenSearch aggregation queries for document listing, delete-by-query for document removal, field updates via update_by_query
**Confidence:** HIGH (OpenSearch APIs verified against official docs; architecture follows established project patterns)

## Summary

Phase 3 adds document management capabilities on top of the Phase 2 ingestion pipeline. Users need to: (1) create named collections and move documents between them, (2) see a complete list of all ingested documents with name, type, collection, and status, and (3) delete documents and confirm their embeddings are removed from OpenSearch.

The key architectural question is how to implement collections without a relational database. After analyzing the three options (field on chunks, separate index, in-memory store), the recommendation is a **hybrid approach: in-memory collection store for collection metadata + a `collection` keyword field on each chunk document in OpenSearch**. This mirrors the existing pattern of in-memory stores (auth_service `_users`, task_service `task_store`) while ensuring OpenSearch queries can filter by collection. The in-memory store holds collection metadata (id, name, owner, created_at), and when a document is assigned to a collection, all its chunks in OpenSearch are updated via `update_by_query` to set the `collection` field.

For document listing, OpenSearch `terms` aggregation on the `document_id` field with a `top_hits` sub-aggregation retrieves unique documents with their metadata (filename, mimetype, collection, indexed_time, chunk count). For deletion, `delete_by_query` with a `term` filter on `document_id` removes all chunks atomically. Both APIs are available on the `AsyncOpenSearch` client already in use.

**Primary recommendation:** Use an in-memory collection store (dict) for collection CRUD, add a `collection` keyword field to the OpenSearch index mapping via put mapping API, and use `update_by_query`/`delete_by_query` for bulk chunk operations. Follow existing project patterns (singleton factory in dependencies.py, APIRouter, service class).

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| opensearch-py[async] | >=3.0.0 | `update_by_query`, `delete_by_query`, `search` with aggregations | Already a dependency; all needed APIs available on AsyncOpenSearch |
| FastAPI | >=0.115.0 | API endpoints for collections and document management | Already a dependency; follows project router pattern |
| Pydantic v2 | (bundled with FastAPI) | Request/response models for collection CRUD | Already available; use for validation of collection names, document IDs |
| structlog | >=25.4.0 | Logging for all new service methods | Already a dependency; project convention |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| uuid (stdlib) | stdlib | Generate collection IDs | Each collection gets a UUID |
| time (stdlib) | stdlib | Timestamps for collection created_at | Same pattern as UploadTask |
| dataclasses (stdlib) | stdlib | Collection model definition | Same pattern as UploadTask, FileTask |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| In-memory collection store | Separate OpenSearch index for collections | OpenSearch index survives restarts but adds complexity; in-memory matches project convention and phase scope |
| In-memory collection store | SQLite for persistent collections | Adds a database dependency; overkill for current phase; can migrate later |
| `update_by_query` for collection assignment | Re-index all chunks with new collection field | Re-indexing requires re-embedding; update_by_query only changes the field value in place |
| `collection` field on chunks | In-memory-only collection->document mapping | Would not survive restart AND would require client-side filtering for all queries; field on chunks lets OpenSearch handle filtering |

**No new dependencies needed.** All required functionality is available from existing libraries.

## Architecture Patterns

### Recommended Project Structure

```
src/
├── api/
│   ├── auth.py              # Phase 1 (exists)
│   ├── documents.py         # Phase 2 (exists) — EXTEND with list + delete endpoints
│   ├── tasks.py             # Phase 2 (exists)
│   └── collections.py       # NEW: collection CRUD endpoints
├── services/
│   ├── auth_service.py      # Phase 1 (exists)
│   ├── document_service.py  # Phase 2 (exists) — EXTEND with list_documents, delete_document
│   ├── task_service.py      # Phase 2 (exists)
│   └── collection_service.py # NEW: CollectionService (in-memory store + OpenSearch sync)
├── models/
│   ├── tasks.py             # Phase 2 (exists)
│   └── collections.py       # NEW: Collection dataclass
├── utils/
│   └── embeddings.py        # Phase 2 (exists) — EXTEND mapping with "collection" field
├── config/
│   └── settings.py          # Phase 2 (exists) — no changes needed
├── dependencies.py          # EXTEND: add get_collection_service()
└── main.py                  # EXTEND: register collections router
```

```
frontend/
├── app/
│   ├── page.tsx             # EXTEND: add navigation cards for Documents and Collections
│   ├── documents/
│   │   └── page.tsx         # NEW: document list with status, collection, delete action
│   └── collections/
│       └── page.tsx         # NEW: collection list, create, view documents in collection
├── lib/
│   └── api.ts               # EXTEND: add collection and document management API functions
└── components/
    ├── document-table.tsx    # NEW: table component for document listing
    └── collection-card.tsx   # NEW: card component for collection display
```

### Pattern 1: In-Memory Collection Store

**What:** A singleton service with a dict-based store for collection metadata, following the same pattern as `auth_service._users` and `task_service.task_store`.
**When to use:** All collection CRUD operations.

```python
# Source: Project convention from services/auth_service.py and services/task_service.py

from dataclasses import dataclass, field
import time
import uuid

@dataclass
class Collection:
    collection_id: str
    name: str
    owner: str
    created_at: float = field(default_factory=time.time)

class CollectionService:
    def __init__(self, opensearch_client):
        self.opensearch = opensearch_client
        # owner_id -> collection_id -> Collection
        self._store: dict[str, dict[str, Collection]] = {}

    def create_collection(self, owner: str, name: str) -> Collection:
        coll_id = str(uuid.uuid4())
        coll = Collection(collection_id=coll_id, name=name, owner=owner)
        self._store.setdefault(owner, {})[coll_id] = coll
        return coll

    def list_collections(self, owner: str) -> list[Collection]:
        return list(self._store.get(owner, {}).values())

    def get_collection(self, owner: str, collection_id: str) -> Collection | None:
        return self._store.get(owner, {}).get(collection_id)

    def delete_collection(self, owner: str, collection_id: str) -> bool:
        user_colls = self._store.get(owner, {})
        if collection_id in user_colls:
            del user_colls[collection_id]
            return True
        return False
```

### Pattern 2: Document Listing via Terms Aggregation + Top Hits

**What:** Use OpenSearch `terms` aggregation on `document_id` (keyword field) with a `top_hits` sub-aggregation to get one representative chunk per document. This returns unique documents with filename, mimetype, collection, indexed_time, and chunk count.
**When to use:** GET /api/documents endpoint for document listing.

```python
# Source: OpenSearch terms aggregation docs + top_hits docs
# https://docs.opensearch.org/latest/aggregations/bucket/terms/
# https://docs.opensearch.org/latest/aggregations/metric/top-hits/

async def list_documents(self, owner: str) -> list[dict]:
    """List all unique documents for an owner with metadata."""
    body = {
        "size": 0,  # We only want aggregation results, not raw hits
        "query": {
            "term": {"owner": owner}
        },
        "aggs": {
            "by_document": {
                "terms": {
                    "field": "document_id",
                    "size": 10000  # max unique documents
                },
                "aggs": {
                    "doc_info": {
                        "top_hits": {
                            "size": 1,
                            "_source": [
                                "filename", "mimetype", "collection",
                                "indexed_time", "document_id"
                            ]
                        }
                    }
                }
            }
        }
    }
    result = await self.opensearch.search(index=INDEX_NAME, body=body)

    documents = []
    for bucket in result["aggregations"]["by_document"]["buckets"]:
        hit = bucket["doc_info"]["hits"]["hits"][0]["_source"]
        documents.append({
            "document_id": bucket["key"],
            "filename": hit.get("filename"),
            "mimetype": hit.get("mimetype"),
            "collection": hit.get("collection"),
            "indexed_time": hit.get("indexed_time"),
            "chunk_count": bucket["doc_count"],
        })
    return documents
```

### Pattern 3: Delete Document via delete_by_query

**What:** Remove all chunks for a document using `delete_by_query` with a `term` filter on `document_id`. Returns the count of deleted chunks for confirmation.
**When to use:** DELETE /api/documents/{document_id}

```python
# Source: OpenSearch delete_by_query API
# https://docs.opensearch.org/latest/api-reference/document-apis/delete-by-query/

async def delete_document(self, owner: str, document_id: str) -> dict:
    """Delete all chunks for a document. Returns deletion count."""
    # First verify the document belongs to this owner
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
            "_source": ["filename"]
        }
    )
    if check["hits"]["total"]["value"] == 0:
        return None  # Not found or not owned by user

    # Delete all chunks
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
        }
    )
    return {
        "document_id": document_id,
        "deleted_chunks": result.get("deleted", 0),
    }
```

### Pattern 4: Assign Document to Collection via update_by_query

**What:** Update all chunks of a document to set/change the `collection` field using OpenSearch Painless script.
**When to use:** When user moves a document to a collection or removes it from a collection.

```python
# Source: OpenSearch update_by_query API
# https://docs.opensearch.org/latest/api-reference/document-apis/update-by-query/

async def move_document_to_collection(
    self, owner: str, document_id: str, collection_id: str | None
) -> dict:
    """Set or clear collection field on all chunks of a document."""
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
                "source": "ctx._source.collection = params.collection",
                "lang": "painless",
                "params": {"collection": collection_id}
            }
        }
    )
    return {
        "document_id": document_id,
        "collection": collection_id,
        "updated_chunks": result.get("updated", 0),
    }
```

### Pattern 5: Add `collection` Field to Existing Index Mapping

**What:** Use the OpenSearch Put Mapping API to add a new `collection` keyword field to the existing `openrag-documents` index. New fields can be added without reindexing; existing documents will have `null` for the new field until updated.
**When to use:** At application startup, after index creation.

```python
# Source: OpenSearch Put Mapping API
# https://docs.opensearch.org/latest/api-reference/index-apis/put-mapping/

async def ensure_collection_field(opensearch_client, index_name: str) -> None:
    """Add 'collection' keyword field to existing index mapping (idempotent)."""
    try:
        await opensearch_client.indices.put_mapping(
            index=index_name,
            body={
                "properties": {
                    "collection": {"type": "keyword"}
                }
            }
        )
    except Exception:
        # Field may already exist — put_mapping is idempotent for same type
        pass
```

### Anti-Patterns to Avoid

- **Do not store collection membership only in-memory:** If the collection-to-document mapping is only in the in-memory store, all assignments are lost on restart AND OpenSearch queries cannot filter by collection. The `collection` field must be on the chunks in OpenSearch.
- **Do not use `_update` on individual chunk documents:** A single document can have hundreds of chunks. Use `update_by_query` to update all chunks atomically in one call.
- **Do not use `text` type for collection field:** Use `keyword` — collections are exact-match identifiers, not full-text searchable. The `document_id`, `owner`, `filename`, and `mimetype` fields are already `keyword` type in the existing mapping.
- **Do not aggregate on `text` type fields:** OpenSearch does not support aggregations on `text` fields by default. The `document_id` and `owner` fields are already `keyword`, so terms aggregation works out of the box.
- **Do not delete a collection without unassigning its documents first:** When deleting a collection, first run `update_by_query` to set `collection: null` on all chunks that reference it, then remove from in-memory store.
- **Do not skip ownership checks on delete/update operations:** Always include `{"term": {"owner": owner}}` in the query to prevent users from modifying other users' documents.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Listing unique documents from chunks | Custom dedup logic iterating all chunks | OpenSearch `terms` aggregation on `document_id` + `top_hits` | OpenSearch does the dedup server-side; returns one entry per unique document_id with doc_count |
| Bulk field updates | Loop over individual chunk `_update` calls | `update_by_query` with Painless script | Single API call updates all matching chunks atomically; much faster than N individual updates |
| Bulk deletion | Loop over individual `delete` calls | `delete_by_query` with term filter | Single API call removes all chunks; returns count of deleted docs for confirmation |
| Pagination of document list | Client-side slicing | `terms` aggregation `size` parameter + `after` for composite agg pagination | For large document sets, composite aggregation supports cursor-based pagination |
| Collection ID generation | Custom incremental IDs | `uuid.uuid4()` | Same pattern as task_id; no collision concerns |

**Key insight:** OpenSearch's aggregation and bulk operation APIs (terms, top_hits, update_by_query, delete_by_query) eliminate the need for application-level loops. Each "document management" operation maps to exactly one OpenSearch API call.

## Common Pitfalls

### Pitfall 1: update_by_query Conflicts on Concurrent Updates

**What goes wrong:** `update_by_query` returns `version_conflict_engine_exception` errors if chunks are being indexed concurrently (e.g., during an active upload).
**Why it happens:** OpenSearch uses optimistic concurrency control; if a chunk document's version changes between the search phase and the update phase, it conflicts.
**How to avoid:** Add `conflicts=proceed` parameter to `update_by_query` calls. This tells OpenSearch to skip conflicting documents rather than abort. For collection assignment, this is safe — the user can retry or the upload will complete with the old collection value.
**Warning signs:** 409 Conflict responses; `failures` array in update_by_query response.

### Pitfall 2: Terms Aggregation Missing Documents (Default Size 10)

**What goes wrong:** Document list only shows 10 documents even though more exist.
**Why it happens:** The `terms` aggregation defaults to `size: 10` buckets. If the user has more than 10 unique documents, the rest are silently omitted.
**How to avoid:** Explicitly set `size: 10000` (or a reasonable upper bound) on the terms aggregation. For very large document sets (>10000), switch to `composite` aggregation with `after` cursor for pagination.
**Warning signs:** Document count in UI doesn't match expected number; always shows exactly 10.

### Pitfall 3: put_mapping Fails if Field Type Changes

**What goes wrong:** Attempting to add a `collection` field as `text` and later changing to `keyword` (or vice versa) fails.
**Why it happens:** OpenSearch does not allow changing the type of an existing field via put_mapping. You can only add new fields or modify field parameters.
**How to avoid:** Always use `keyword` type for the `collection` field from the start. The put_mapping call is idempotent for the same type — calling it multiple times with `{"collection": {"type": "keyword"}}` is safe.
**Warning signs:** `illegal_argument_exception: mapper [collection] cannot be changed from type [text] to [keyword]`.

### Pitfall 4: Deleting Collection Without Cleaning Up Document References

**What goes wrong:** After deleting a collection, documents still show the deleted collection_id in their `collection` field. UI displays "unknown collection" or broken references.
**Why it happens:** The in-memory store deletion doesn't automatically update OpenSearch chunks.
**How to avoid:** Before removing a collection from the in-memory store, run `update_by_query` to set `collection: null` on all chunks where `collection` equals the deleted collection_id. This is a mandatory pre-deletion step.
**Warning signs:** Document list shows collection IDs that don't resolve to any collection name.

### Pitfall 5: In-Memory Store Lost on Restart

**What goes wrong:** All collection metadata (names, IDs) disappears after backend restart.
**Why it happens:** In-memory dict is not persisted. Same limitation as auth_service users and task_service tasks.
**How to avoid:** This is a **known and accepted limitation for this phase**, consistent with the project's existing pattern. Document it clearly. The `collection` field values survive on OpenSearch chunks, but the collection names/metadata are lost. A future phase can add persistence (SQLite, separate OpenSearch index, etc.). For now, collections are ephemeral — this is the tradeoff of matching the project's in-memory convention.
**Warning signs:** After restart, document list still shows collection IDs but collection names are unknown. Mitigate by showing collection_id as fallback in the UI.

### Pitfall 6: Frontend DELETE Requests Not Proxied

**What goes wrong:** DELETE /api/documents/{id} returns 405 Method Not Allowed.
**Why it happens:** The proxy route at `frontend/app/api/[...path]/route.ts` might not export a DELETE handler.
**How to avoid:** The existing proxy route already exports DELETE handler — verified in codebase. No changes needed to the proxy.
**Warning signs:** 405 responses for DELETE or PATCH requests from the frontend.

## Code Examples

### Collection CRUD API Endpoints

```python
# Source: Project convention from api/documents.py and api/auth.py

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from dependencies import get_current_user, get_collection_service

router = APIRouter(prefix="/api/collections", tags=["collections"])

class CreateCollectionRequest(BaseModel):
    name: str

class MoveDocumentRequest(BaseModel):
    collection_id: str | None  # None to unassign

@router.post("")
async def create_collection(
    body: CreateCollectionRequest,
    current_user: dict = Depends(get_current_user),
):
    service = get_collection_service()
    coll = service.create_collection(owner=current_user["id"], name=body.name)
    return {"collection_id": coll.collection_id, "name": coll.name}

@router.get("")
async def list_collections(current_user: dict = Depends(get_current_user)):
    service = get_collection_service()
    colls = service.list_collections(owner=current_user["id"])
    return [{"collection_id": c.collection_id, "name": c.name, "created_at": c.created_at} for c in colls]

@router.delete("/{collection_id}")
async def delete_collection(
    collection_id: str,
    current_user: dict = Depends(get_current_user),
):
    service = get_collection_service()
    # Unassign all documents from this collection first
    await service.unassign_collection_documents(
        owner=current_user["id"], collection_id=collection_id
    )
    deleted = service.delete_collection(owner=current_user["id"], collection_id=collection_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Collection not found")
    return {"deleted": True}
```

### Document List and Delete API Endpoints

```python
# Source: Extends existing api/documents.py

@router.get("")
async def list_documents(current_user: dict = Depends(get_current_user)):
    """List all documents for the current user with metadata."""
    document_service = get_document_service()
    docs = await document_service.list_documents(owner=current_user["id"])
    return docs

@router.delete("/{document_id}")
async def delete_document(
    document_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Delete a document and all its chunks from OpenSearch."""
    document_service = get_document_service()
    result = await document_service.delete_document(
        owner=current_user["id"], document_id=document_id
    )
    if result is None:
        raise HTTPException(status_code=404, detail="Document not found")
    return result

@router.patch("/{document_id}/collection")
async def move_document(
    document_id: str,
    body: MoveDocumentRequest,
    current_user: dict = Depends(get_current_user),
):
    """Assign or unassign a document to/from a collection."""
    document_service = get_document_service()
    result = await document_service.move_document_to_collection(
        owner=current_user["id"],
        document_id=document_id,
        collection_id=body.collection_id,
    )
    return result
```

### Frontend API Functions

```typescript
// Source: Extends existing frontend/lib/api.ts

export interface DocumentInfo {
  document_id: string;
  filename: string;
  mimetype: string;
  collection: string | null;
  indexed_time: string;
  chunk_count: number;
}

export interface CollectionInfo {
  collection_id: string;
  name: string;
  created_at: number;
}

export async function listDocuments(): Promise<DocumentInfo[]> {
  const res = await fetch("/api/documents", { credentials: "include" });
  if (!res.ok) throw new Error(`Erro ${res.status}`);
  return res.json();
}

export async function deleteDocument(documentId: string): Promise<{ deleted_chunks: number }> {
  const res = await fetch(`/api/documents/${documentId}`, {
    method: "DELETE",
    credentials: "include",
  });
  if (!res.ok) throw new Error(`Erro ${res.status}`);
  return res.json();
}

export async function moveDocument(
  documentId: string,
  collectionId: string | null
): Promise<void> {
  const res = await fetch(`/api/documents/${documentId}/collection`, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ collection_id: collectionId }),
  });
  if (!res.ok) throw new Error(`Erro ${res.status}`);
}

export async function listCollections(): Promise<CollectionInfo[]> {
  const res = await fetch("/api/collections", { credentials: "include" });
  if (!res.ok) throw new Error(`Erro ${res.status}`);
  return res.json();
}

export async function createCollection(name: string): Promise<CollectionInfo> {
  const res = await fetch("/api/collections", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
  if (!res.ok) throw new Error(`Erro ${res.status}`);
  return res.json();
}

export async function deleteCollection(collectionId: string): Promise<void> {
  const res = await fetch(`/api/collections/${collectionId}`, {
    method: "DELETE",
    credentials: "include",
  });
  if (!res.ok) throw new Error(`Erro ${res.status}`);
}
```

### Startup: Ensure Collection Field in Mapping

```python
# Source: Extends existing main.py startup

@app.on_event("startup")
async def startup_event():
    seed_admin_user(ADMIN_EMAIL, ADMIN_PASSWORD)

    opensearch_client = get_opensearch_client()
    await init_index(opensearch_client, INDEX_NAME)

    # Phase 3: ensure collection field exists in mapping
    await opensearch_client.indices.put_mapping(
        index=INDEX_NAME,
        body={"properties": {"collection": {"type": "keyword"}}}
    )

    logger.info("OpenSearch index initialized", index=INDEX_NAME)
    logger.info("OpenRAG backend started")
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Application-level loops for bulk updates | `update_by_query` with Painless scripts | OpenSearch 1.0+ | Single API call replaces N individual updates |
| Application-level dedup for listing | `terms` aggregation + `top_hits` | OpenSearch 1.0+ | Server-side dedup; returns unique documents with metadata |
| Application-level loops for bulk delete | `delete_by_query` | OpenSearch 1.0+ | Single API call removes all matching chunks |
| Reindex to add new fields | `put_mapping` for new fields | OpenSearch 1.0+ | Add fields without reindexing; existing docs get null |

**Deprecated/outdated:**
- Using `_update` in a loop for bulk operations: always prefer `update_by_query` for batch field changes.
- Using `fielddata: true` on text fields for aggregations: use `keyword` type fields instead.

## Open Questions

1. **Collection persistence across restarts**
   - What we know: In-memory store matches project convention (auth_service, task_service). Collection field values survive on OpenSearch chunks.
   - What's unclear: Should we reconstruct collection metadata from OpenSearch chunk data on startup?
   - Recommendation: Do NOT reconstruct on startup for this phase. Accept that collection names are lost on restart. This keeps the implementation simple and consistent. A future phase can add SQLite or a dedicated OpenSearch index for collection metadata persistence. The `collection` field on chunks stores the `collection_id`, which is meaningless without the name mapping — this is the known tradeoff.

2. **Pagination for large document lists**
   - What we know: `terms` aggregation supports `size` up to 10000. For larger sets, `composite` aggregation with `after` cursor is needed.
   - What's unclear: Will any user have >10000 documents in this phase?
   - Recommendation: Use `terms` aggregation with `size: 10000` for now. Add composite aggregation pagination only if needed. Document the 10000 document limit.

3. **Rename collection**
   - What we know: Requirements specify create, manage, and move documents. "Manage" could include rename.
   - What's unclear: Is rename a required operation?
   - Recommendation: Implement rename as a simple in-memory store update (no OpenSearch changes needed since chunks store collection_id, not name). Low cost to add.

4. **Confirmation dialog for document deletion**
   - What we know: Success criterion says "usuario pode deletar um documento e confirmar que seus embeddings foram removidos."
   - What's unclear: Does "confirmar" mean a confirmation dialog before delete, or confirmation after delete that chunks were removed?
   - Recommendation: Both. Show a confirmation dialog before delete (standard UX), and after deletion show the count of removed chunks (returned by `delete_by_query` response `deleted` field).

## Sources

### Primary (HIGH confidence)
- OpenSearch [update_by_query API](https://docs.opensearch.org/latest/api-reference/document-apis/update-by-query/) — verified request format with term query + Painless script
- OpenSearch [delete_by_query API](https://docs.opensearch.org/latest/api-reference/document-apis/delete-by-query/) — verified term filter syntax and response format with `deleted` count
- OpenSearch [terms aggregation](https://docs.opensearch.org/latest/aggregations/bucket/terms/) — verified `size` parameter, bucket structure with `doc_count`
- OpenSearch [top_hits aggregation](https://docs.opensearch.org/latest/aggregations/metric/top-hits/) — verified nested usage within terms, `_source` filtering, `size: 1` for representative doc
- OpenSearch [put_mapping API](https://docs.opensearch.org/latest/api-reference/index-apis/put-mapping/) — verified adding new keyword field to existing index is safe and idempotent
- OpenSearch [Python client](https://opensearch-project.github.io/opensearch-py/api-ref/clients/opensearch_client.html) — verified `AsyncOpenSearch` has `delete_by_query`, `update_by_query`, `search` methods
- Project codebase: `src/dependencies.py`, `src/services/auth_service.py`, `src/services/task_service.py`, `src/services/document_service.py`, `src/utils/embeddings.py` — verified in-memory store pattern, singleton factory pattern, index mapping structure

### Secondary (MEDIUM confidence)
- OpenSearch [Python async guide](https://github.com/opensearch-project/opensearch-py/blob/main/guides/async.md) — AsyncOpenSearch has same API surface as sync client
- OpenSearch [document lifecycle guide](https://github.com/opensearch-project/opensearch-py/blob/main/guides/document_lifecycle.md) — confirmed CRUD patterns

### Tertiary (LOW confidence)
- `conflicts=proceed` parameter for `update_by_query`: behavior inferred from Elasticsearch compatibility (OpenSearch forked from ES 7.10). Verify with local testing.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — no new dependencies; all APIs verified against official OpenSearch docs
- Architecture: HIGH — follows established project patterns (in-memory stores, singleton factories, APIRouter); OpenSearch APIs confirmed available
- Pitfalls: HIGH — identified from OpenSearch official docs (aggregation size defaults, mapping constraints, conflict handling) and project codebase analysis (proxy route, ownership checks)
- Collection management approach: HIGH — hybrid in-memory + OpenSearch field is the pragmatic choice matching project conventions with data durability where it matters (on the chunks)

**Research date:** 2026-03-14
**Valid until:** 2026-04-14 (stable domain; OpenSearch APIs are mature and unlikely to change)
