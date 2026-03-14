---
phase: 03-gestao
plan: 01
subsystem: api, ui
tags: [opensearch, fastapi, nextjs, collections, document-management, aggregation, update_by_query, delete_by_query]

# Dependency graph
requires:
  - phase: 02-ingestao
    provides: DocumentService with process_upload_file, OpenSearch index with document chunks
provides:
  - Collection CRUD with in-memory store and OpenSearch sync
  - Document listing via terms aggregation
  - Document deletion via delete_by_query
  - Document collection assignment via update_by_query
  - Frontend documents management page with table and actions
  - Frontend collections management page with create/delete
  - Home page navigation cards for Documents and Collections
affects: [04-busca, future collection-scoped search]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "In-memory store with OpenSearch sync for collection unassignment"
    - "Terms aggregation with top_hits for document listing"
    - "update_by_query with Painless script for bulk field updates"
    - "delete_by_query for document removal"

key-files:
  created:
    - src/models/collections.py
    - src/services/collection_service.py
    - src/api/collections.py
    - frontend/app/documents/page.tsx
    - frontend/app/collections/page.tsx
  modified:
    - src/services/document_service.py
    - src/api/documents.py
    - src/dependencies.py
    - src/main.py
    - frontend/lib/api.ts
    - frontend/app/page.tsx

key-decisions:
  - "In-memory collection store follows existing project convention (same as auth_service, task_service)"
  - "Collection keyword field added via put_mapping at startup (not in INDEX_BODY) for existing index compatibility"
  - "Terms aggregation with top_hits for document listing avoids scanning all chunks"

patterns-established:
  - "OpenSearch update_by_query with Painless for bulk field mutations"
  - "Ownership verification pattern: search size:1 before destructive operations"
  - "Frontend page pattern: useCallback fetchData, error/loading/success states, window.confirm for deletes"

# Metrics
duration: 16min
completed: 2026-03-14
---

# Phase 3 Plan 1: Document & Collection Management Summary

**Collection CRUD with in-memory store, document listing via OpenSearch terms aggregation, delete/move via bulk queries, and frontend management pages**

## Performance

- **Duration:** 16 min
- **Started:** 2026-03-14T20:45:40Z
- **Completed:** 2026-03-14T21:01:40Z
- **Tasks:** 2
- **Files modified:** 12

## Accomplishments
- Collection CRUD backend with in-memory store and automatic document unassignment on delete
- Document listing via terms aggregation returning filename, mimetype, collection, chunk count, indexed time
- Document deletion removing all chunks from OpenSearch with deleted count feedback
- Document collection assignment updating all chunks via update_by_query with Painless script
- Frontend documents page with table, delete confirmation, and collection dropdown
- Frontend collections page with create form and card grid with delete
- Home page navigation cards for Upload, Documents, and Collections

## Task Commits

Each task was committed atomically:

1. **Task 1: Backend -- collection service, document management endpoints, OpenSearch mapping** - `8bd2965` (feat)
2. **Task 2: Frontend -- documents page, collections page, API client, home nav cards** - `e1b226a` (feat)

## Files Created/Modified
- `src/models/collections.py` - Collection dataclass with UUID, name, owner, timestamp
- `src/services/collection_service.py` - In-memory collection store with OpenSearch sync for unassignment
- `src/services/document_service.py` - Extended with list_documents, delete_document, move_document_to_collection
- `src/api/collections.py` - Collection CRUD endpoints (POST, GET, DELETE)
- `src/api/documents.py` - Extended with GET list, DELETE, PATCH collection endpoints
- `src/dependencies.py` - Added get_collection_service singleton factory
- `src/main.py` - Included collections router and collection field mapping at startup
- `frontend/lib/api.ts` - Added 6 typed API functions and 2 interfaces
- `frontend/app/documents/page.tsx` - Document management table with delete and collection dropdown
- `frontend/app/collections/page.tsx` - Collection list with create form and delete
- `frontend/app/page.tsx` - Added Documents and Collections navigation cards

## Decisions Made
- In-memory collection store follows existing project convention (same as auth_service, task_service)
- Collection keyword field added via put_mapping at startup rather than in INDEX_BODY, so existing indexes get the field too
- Terms aggregation with top_hits sub-aggregation for document listing avoids scanning every chunk individually

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Document management layer complete, ready for search/RAG features in Phase 4
- Collection-scoped search can filter by collection keyword field
- In-memory collection store resets on restart (same limitation as other stores)

---
*Phase: 03-gestao*
*Completed: 2026-03-14*
