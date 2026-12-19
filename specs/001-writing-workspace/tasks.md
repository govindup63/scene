# Tasks: Scene Version One, the Writing Workspace

**Input**: Design documents in `specs/001-writing-workspace/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

**Tests**: Required by the constitution (Principle VI). Every test task comes before the
implementation it covers and must be seen to fail first.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel with its neighbours (different files, no dependency)
- **[Story]**: the user story the task serves; tasks without one are shared

## Phase 1: Setup

- [x] T001 Create root `package.json` with Bun workspaces (`apps/*`, `packages/*`), `tsconfig.base.json` (strict), `biome.json`, `.gitignore`, `.env.example`
- [x] T002 [P] Scaffold `packages/shared` and `packages/script` with `package.json`, `tsconfig.json`, Vitest config
- [x] T003 [P] Scaffold `apps/server` (Hono, tsx) and `apps/web` (Vite, React, Tailwind, React Router, TanStack Query) with Vitest config
- [x] T004 Root scripts: `dev`, `build`, `check`, `test`, `e2e`

## Phase 2: Foundation (blocks every story)

- [x] T005 [P] Tests for roles and permissions in `packages/shared/tests/permissions.test.ts`
- [x] T006 [P] `packages/shared/src`: roles, `can(role, action)`, zod schemas for every request and response in contracts/http-api.md, document name helpers, board item types, real-time message types
- [x] T007 Drizzle schema and migrations for every table in data-model.md in `apps/server/src/db/`; client that picks postgres.js or PGlite from `DATABASE_URL`
- [x] T008 `apps/server/src/config.ts`: env parsing with defaults, first-start `AUTH_SECRET` generation into `DATA_DIR`
- [x] T009 Test helper in `apps/server/tests/helpers.ts`: fresh in-memory database, app instance, `signUp(name)` returning a cookie-carrying client
- [x] T010 Tests for sign-up, sign-in, first-user-is-admin, disabled account refused in `apps/server/tests/auth.test.ts`
- [x] T011 Better Auth setup with Drizzle adapter and admin plugin, session middleware, error shape, `GET /api/me`, `GET /api/instance` in `apps/server/src/auth/` and `apps/server/src/routes/instance.ts`
- [x] T012 `requireRole(minRole)` middleware returning 404 for non-members and 403 for insufficient role in `apps/server/src/auth/require-role.ts`, with tests
- [x] T013 [P] Web shell: router, layout, API client with typed errors, auth client, sign-in and sign-up pages, signed-in guard in `apps/web/src/`

**Checkpoint**: a person can sign up and sign in against a running server.

## Phase 3: User Story 1, Write a script on the Page (P1)

**Goal**: A signed-in writer creates a project and writes a correctly formatted script by keyboard, saved automatically.

**Independent Test**: quickstart.md scenario 1.

### Tests

- [x] T014 [P] [US1] Fountain parse, serialise, and round-trip tests with fixtures in `packages/script/tests/fountain.test.ts` (at least 20 fixture scripts, SC-008)
- [x] T015 [P] [US1] Tests for `detectElementType`, `nextElementType`, `normalizeCharacterName`, `listScenes`, `sceneAt`, `locations` in `packages/script/tests/typing.test.ts` and `structure.test.ts`
- [x] T016 [P] [US1] Tests for `elementsToPm` and `pmToElements` in `packages/script/tests/pm.test.ts`
- [x] T017 [P] [US1] Tests for format profiles, `layout`, `pageCount` in `packages/script/tests/layout.test.ts`
- [x] T018 [P] [US1] Project route tests (create, list, get, rename, delete, access rules) in `apps/server/tests/projects.test.ts`
- [x] T019 [P] [US1] Real-time tests: authenticated connect, refusal without session, persistence across server restart in `apps/server/tests/realtime.test.ts`

### Implementation

- [x] T020 [P] [US1] `packages/script/src`: types, Fountain parser and serialiser
- [x] T021 [P] [US1] `packages/script/src`: typing helpers, structure helpers, ProseMirror conversion
- [x] T022 [P] [US1] `packages/script/src`: four format profiles, layout, page count
- [x] T023 [US1] Project routes in `apps/server/src/routes/projects.ts` (creates owner membership and a default board)
- [x] T024 [US1] Hocuspocus server at `/collab` with cookie authentication, document name validation, Postgres persistence in `apps/server/src/realtime/`
- [x] T025 [US1] Project list, create-project dialog with format picker, project layout with Page tab in `apps/web/src/features/projects/`
- [x] T026 [US1] Tiptap schema with the seven element nodes and three marks, per-format CSS layout in `apps/web/src/features/page/`
- [x] T027 [US1] Keymap (Tab, Shift-Tab, Enter), auto-detection on input, element picker in `apps/web/src/features/page/keymap.ts`, with tests
- [x] T028 [US1] Collaboration provider helper, IndexedDB persistence, save status indicator in `apps/web/src/lib/collab.ts` and `apps/web/src/features/page/status.tsx`
- [x] T029 [US1] Character and location completion from the script in `apps/web/src/features/page/completion.ts`, with tests
- [x] T030 [US1] Scene list sidebar, page count, title page editor in `apps/web/src/features/page/`
- [x] T031 [US1] Playwright test for scenario 1 in `apps/web/e2e/us1-write.spec.ts`

**Checkpoint**: MVP. A single writer can write and keep a script.

## Phase 4: User Story 2, Run your own Scene (P2)

**Goal**: One command installs a working instance; first account is admin; admin controls sign-up.

**Independent Test**: quickstart.md scenario 2.

- [x] T032 [P] [US2] Admin route tests (settings, users, disable, last-admin guard, reset link, invite-only sign-up) in `apps/server/tests/admin.test.ts`
- [x] T033 [US2] Admin routes, password reset link routes, invite-only enforcement in the sign-up hook in `apps/server/src/routes/admin.ts` and `apps/server/src/auth/`
- [x] T034 [P] [US2] Admin pages (settings, users, issue reset link) and reset-with-link page in `apps/web/src/features/admin/` and `features/auth/`
- [x] T035 [US2] Server serves the built web client; `Dockerfile`, `docker-compose.yml` with Postgres and named volumes, health check
  - Not verified: serving the built client is tested (`apps/server/tests/web-client.test.ts`) and used by the end-to-end suite, but the image has never been built and the compose stack never brought up, because Docker is not available on the build machine.
- [x] T036 [US2] `readme.md`: install with one command, configuration reference, upgrade and backup notes, file tree

## Phase 5: User Story 3, Share a project (P2)

**Goal**: Owners invite people with roles; access rules hold everywhere.

**Independent Test**: quickstart.md scenario 3.

- [x] T037 [P] [US3] Member and invitation route tests, including last-owner guard, email-bound invitation, expired and reused tokens, non-member gets 404 on every project route in `apps/server/tests/sharing.test.ts`
- [x] T038 [P] [US3] Real-time tests: viewer connection is read-only; removed member is disconnected; `access-changed` is delivered in `apps/server/tests/realtime-access.test.ts`
- [x] T039 [US3] Member and invitation routes in `apps/server/src/routes/members.ts` and `invitations.ts`
- [x] T040 [US3] Read-only connections for viewers, connection revocation, stateless broadcast helper in `apps/server/src/realtime/`
- [x] T041 [US3] Members panel, invite dialog, invitation accept page, read-only state for viewers, handling of `access-changed` and `project-deleted` in `apps/web/src/features/projects/`
- [x] T042 [US3] Playwright test for scenario 3 in `apps/web/e2e/us3-share.spec.ts`

## Phase 6: User Story 4, Write together (P3)

**Goal**: Live cursors and presence; offline edits merge.

**Independent Test**: quickstart.md scenario 4.

- [x] T043 [P] [US4] Real-time test: two providers edit concurrently and converge; one goes offline and merges on return in `apps/server/tests/realtime-merge.test.ts`
- [x] T044 [US4] Collaboration cursors with name and stable colour, presence avatars in the project header in `apps/web/src/features/page/presence.tsx`
- [x] T045 [US4] Offline banner, unsent-changes state, authentication-failure handling with local Fountain download in `apps/web/src/lib/collab.ts`
- [x] T046 [US4] Playwright test for scenario 4 with two browser contexts in `apps/web/e2e/us4-together.spec.ts`

## Phase 7: User Story 5, The Desk (P3)

**Goal**: Freeform boards holding text, images, audio, drawings, links, attachments, with a document view.

**Independent Test**: quickstart.md scenario 5.

- [x] T047 [P] [US5] Board and file route tests (CRUD, upload limit with 413, mime detection, member-only download, Range support) in `apps/server/tests/boards.test.ts` and `files.test.ts`
- [x] T048 [P] [US5] Unit tests for the board store (add, move, resize, duplicate, delete, reorder, reading order) in `apps/web/tests/board-store.test.ts`
- [x] T049 [US5] Board routes and local-disk storage with file routes in `apps/server/src/routes/boards.ts`, `files.ts`, `apps/server/src/storage/`
- [x] T050 [US5] Board store over the board Yjs document in `apps/web/src/features/desk/store.ts`
- [x] T051 [US5] Board surface with React Flow: pan, zoom, select, multi-select, move, resize, duplicate, delete; board list and creation in `apps/web/src/features/desk/`
- [x] T052 [P] [US5] Item nodes: text (click-to-type), image (full-size viewer), audio (player), link, attachment in `apps/web/src/features/desk/items/`
- [x] T053 [P] [US5] Drawing tool with perfect-freehand in `apps/web/src/features/desk/drawing.tsx`
- [x] T054 [US5] Drop, paste, and upload handling with size-limit errors in `apps/web/src/features/desk/ingest.ts`
- [x] T055 [US5] Document view sharing the same items, with reorder, in `apps/web/src/features/desk/document-view.tsx`
- [x] T056 [US5] Playwright test for scenario 5 in `apps/web/e2e/us5-desk.spec.ts`

## Phase 8: User Story 6, Characters connect the Desk and the Page (P4)

**Goal**: Characters made on the Desk complete in the script, show in a margin while writing, and link back.

**Independent Test**: quickstart.md scenario 6.

- [x] T057 [P] [US6] Character route tests (CRUD, duplicate name 409, case-insensitive uniqueness) in `apps/server/tests/characters.test.ts`
- [x] T058 [US6] Character routes with `characters-changed` broadcast in `apps/server/src/routes/characters.ts`
- [x] T059 [US6] Character frame item, create-character action, assignment of items by position in `apps/web/src/features/characters/frame.tsx`, with store tests
- [x] T060 [US6] Completion includes project characters in `apps/web/src/features/page/completion.ts`
- [x] T061 [US6] Margin panel: characters in the current scene with notes and images, create-character shortcut for unknown names in `apps/web/src/features/characters/margin.tsx`
- [x] T062 [US6] Navigation from a name to the character's frame on its board; rename with optional update of script cues in `apps/web/src/features/characters/`
- [x] T063 [US6] Playwright test for scenario 6 in `apps/web/e2e/us6-characters.spec.ts`

## Phase 9: User Story 7, In and out (P4)

**Goal**: Export PDF and Fountain, import Fountain, download the project archive.

**Independent Test**: quickstart.md scenario 7.

- [x] T064 [P] [US7] PDF tests (page size, font, title page, page numbers, MORE and CONT'D) in `packages/script/tests/pdf.test.ts`
- [x] T065 [P] [US7] Archive route test (owner only, contents) in `apps/server/tests/archive.test.ts`
- [x] T066 [US7] `renderPdf` in `packages/script/src/pdf.ts`
- [x] T067 [US7] Archive route reading Yjs documents on the server in `apps/server/src/routes/archive.ts`
- [x] T068 [US7] Export menu (PDF, Fountain), Fountain import with confirmation, archive download in `apps/web/src/features/page/io.tsx`
- [x] T069 [US7] Paste handling: keep recognisable script elements, drop foreign formatting in `apps/web/src/features/page/paste.ts`, with tests
- [x] T070 [US7] Playwright test for scenario 7 in `apps/web/e2e/us7-io.spec.ts`

## Phase 10: Polish

- [x] T071 Edge cases from the spec not yet covered by a test: disk-full upload error, deleted character leaves script untouched, invitation shows which account will join
  - Disk full: the server test makes the file write fail with `ENOSPC`; the browser test answers the upload with the server's 507 response, since the real disk cannot be filled in a test.
- [x] T072 Performance checks: 120-page script typing, 300-item board (SC-004, SC-007)
  - `apps/web/e2e/performance.spec.ts`, in headless Chromium; each run prints its numbers.
- [ ] T073 Run every scenario in quickstart.md by hand in a browser and record the result
  - Not done by hand. Scenarios 1 and 3 to 7 run automatically in Chromium (`apps/web/e2e/us*.spec.ts`), including the parts of scenario 2 that need no Docker (first account is admin, invite-only sign-up, reset link). Scenario 2's `docker compose up` and restart have not been run.

## Phase 11: Arrows on the Desk (added after version one)

**Goal**: FR-046 and FR-047. Arrows that connect two items or sit freely on the board.

- [x] T074 [P] [US5] Store and geometry tests for arrows (create, attach, detach, follow a moved item, end on the item's border, item deleted leaves a free end) in `apps/web/tests/board-arrows.test.ts`
- [x] T075 [US5] `arrow` item type in `packages/shared`, store support in `apps/web/src/features/desk/store.ts`, geometry in `apps/web/src/features/desk/arrows.ts`
- [x] T076 [US5] Arrow tool, rendering, selection, end handles, colour, delete in `apps/web/src/features/desk/`
- [x] T077 [US5] Playwright test for arrows in `apps/web/e2e/us5-desk.spec.ts`

## Phase 12: Audio waveform and theme choice (added after version one)

- [x] T078 [P] [US5] Tests for peak extraction, time formatting, and seek maths in `apps/web/tests/desk-audio.test.ts`
- [x] T079 [US5] Waveform audio card with play, seek, scrub, hover time, and keyboard control in `apps/web/src/features/desk/items/` (FR-048)
- [x] T080 [P] Tests for theme choice (stored value, system fallback, attribute on the root element) in `apps/web/tests/theme.test.tsx`
- [x] T081 Theme switch (light, dark, system) in the header, applied before first paint (FR-049)
- [ ] T082 Playwright tests for the waveform card and the theme switch

## Dependencies

- Phase 1 → Phase 2 → everything else.
- `packages/script` tasks (T014 to T017, T020 to T022, T064, T066) depend only on Phase 1.
- Phase 3 server tasks (T018, T019, T023, T024) depend on Phase 2.
- Phases 5 and 6 depend on Phase 3. Phase 7 depends on Phase 3. Phase 8 depends on Phases 3 and 7. Phase 9 depends on Phase 3 (archive also on Phase 7).

## Execution waves

| Wave | Runs in parallel | Tasks |
|---|---|---|
| 1 | Script package; Server; Web shell | T014 to T017, T020 to T022, T064, T066 / T005 to T012, T018, T019, T023, T024, T032, T033, T037 to T040, T043, T047, T049, T057, T058, T065, T067 / T013, T025, T034, T041 (UI against contracts) |
| 2 | Page; Desk | T026 to T030, T044, T045, T068, T069 / T048, T050 to T055 |
| 3 | Characters; Self-hosting | T059 to T062 / T035, T036 |
| 4 | End-to-end and polish | T031, T042, T046, T056, T063, T070, T071 to T073 |
