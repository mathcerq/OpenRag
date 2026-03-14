---
phase: 02-ingestao
plan: "02"
subsystem: ui
tags: [nextjs, react, typescript, tailwind, drag-and-drop, file-upload, polling]

# Dependency graph
requires:
  - phase: 02-01
    provides: Upload API endpoints (/api/documents/upload, /api/documents/upload/batch, /api/tasks/{taskId})
  - phase: 01-02
    provides: Auth cookie + useAuth context + Next.js proxy route
provides:
  - Upload page at /upload with drag-and-drop and file picker
  - Typed API client (uploadFile, uploadBatch, getTaskStatus)
  - UploadDropzone component with native HTML5 drag events
  - TaskStatus component with real-time polling
  - Navigation from home page to /upload
affects:
  - 03-colecoes (collections page will need similar card on home page grid)
  - 03-busca (search page will reuse api.ts pattern for search API client)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Native HTML5 drag-and-drop (no external library) for file upload
    - Recursive polling with setTimeout (not setInterval) for clean cancellation via stopped flag
    - FormData multipart via Next.js proxy (arrayBuffer body forwarding works for multipart)
    - Counter-based ID generation for list keys without external UUID library

key-files:
  created:
    - frontend/lib/api.ts
    - frontend/components/upload-dropzone.tsx
    - frontend/components/task-status.tsx
    - frontend/app/upload/page.tsx
  modified:
    - frontend/app/page.tsx

key-decisions:
  - "Native HTML5 drag events (no react-dropzone) — keeps bundle small, no external dependency"
  - "Recursive setTimeout polling (not setInterval) — easier to cancel via stopped flag in useEffect cleanup"
  - "All error messages in Portuguese — consistent with rest of UI"
  - "Auto-dismiss errors after 10s with X button — non-blocking feedback for transient failures"

patterns-established:
  - "API client in frontend/lib/api.ts: typed functions, credentials: include, Portuguese error messages"
  - "Auth guard pattern: useEffect check + router.replace('/login') if !isAuthenticated"
  - "Home page card grid: grid-cols-1 md:grid-cols-2 for future phase navigation items"

# Metrics
duration: 3min
completed: 2026-03-14
---

# Phase 2 Plan 02: Upload Frontend Summary

**Drag-and-drop upload interface with native HTML5 events, real-time batch polling, and typed API client — single file uploads show instant indexed/duplicado/vazio feedback, multiple files trigger task-based progress tracking with per-file status badges**

## Performance

- **Duration:** 3 min
- **Started:** 2026-03-14T14:47:52Z
- **Completed:** 2026-03-14T14:51:00Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments

- Typed API client with uploadFile, uploadBatch, getTaskStatus — Portuguese error messages, credentials: include for httpOnly cookie
- UploadDropzone with native HTML5 drag-and-drop, file picker, three visual states (default/dragging/uploading), file extension and size validation
- TaskStatus with recursive setTimeout polling (not setInterval), progress bar, per-file status badges with pulse animation for running, duplicate highlighting
- Upload page at /upload: auth-protected, single file results list, batch task panels, dismissible error alerts (auto-expire 10s)
- Home page navigation card grid (md:grid-cols-2) ready for Phase 3 collection/search cards

## Task Commits

Each task was committed atomically:

1. **Task 1: API client + upload dropzone + task status components** - `99de3fb` (feat)
2. **Task 2: Upload page + navigation from home page** - `c088b2d` (feat)

**Plan metadata:** (docs commit follows)

## Files Created/Modified

- `frontend/lib/api.ts` - Typed API client: uploadFile, uploadBatch, getTaskStatus with full error handling
- `frontend/components/upload-dropzone.tsx` - Native HTML5 drag-and-drop zone, file picker, visual states, extension validation
- `frontend/components/task-status.tsx` - Real-time polling component with progress bar, per-file status badges
- `frontend/app/upload/page.tsx` - Auth-protected upload page combining all components, error management
- `frontend/app/page.tsx` - Updated home page with top bar, navigation card grid linking to /upload

## Decisions Made

- **Native HTML5 drag events**: Used onDragOver/onDragEnter/onDragLeave/onDrop directly — no react-dropzone or other library. Keeps bundle small.
- **Recursive setTimeout polling**: Instead of setInterval, used an async recursive function with a `stopped` flag set in useEffect cleanup. This avoids interval firing during slow network and ensures clean cancellation.
- **All error messages in Portuguese**: Consistent UX — "Servico de processamento de documentos indisponivel. Tente novamente em alguns minutos." (503), "Arquivo excede o limite de tamanho permitido." (413).
- **Auto-dismiss errors after 10s**: Errors auto-expire via a `dismissAt` timestamp, with manual X button override. Non-blocking for batch workflows.
- **Counter-based list keys**: Used a module-level counter (`_counter`) for React list keys instead of crypto.randomUUID — avoids hydration issues and SSR concerns.

## Deviations from Plan

None — plan executed exactly as written. The proxy route already forwarded multipart Content-Type headers correctly (confirmed: all headers except "host" are forwarded, which includes `Content-Type: multipart/form-data; boundary=...`).

## Issues Encountered

None.

## Next Phase Readiness

- Upload flow is fully implemented — users can drag PDF/image/text files, see single-file instant results, and track batch progress in real-time
- Home page navigation grid is ready for Phase 3 cards (collections, search)
- api.ts pattern is ready to extend with search API functions in Phase 3
- No blockers for Phase 3

---
*Phase: 02-ingestao*
*Completed: 2026-03-14*
