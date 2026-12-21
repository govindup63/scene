# Tasks: The Reader

**Sources of truth**: `spec.md` (behaviour), `DESIGN.md` section "The Reader" (interface),
`contracts/reader.md` (the agreement between server and client), `plan.md` (decisions).

**Rules for every task**: tests first, using the scripted model; no behaviour removed; `bun run
check`, `bun run test`, and `bun run e2e` pass at the end of each wave; with no model connected,
every existing test still passes unchanged.

## Wave A: server and client foundation, in parallel

**Server (`packages/shared/src/reader.ts`, `apps/server/src/reader/`, `apps/server/tests/reader-*`)**

- [x] R01 `packages/shared/src/reader.ts` first: schemas and types for every request, response, event, reference, note, and the stateless message in the contract
- [x] R02 Migration and settings: `reader_settings`, project switch columns, `reader_usage`; key encryption; admin routes; project switch routes with broadcast (US1)
- [x] R03 `ReaderModel` interface with OpenRouter, OpenAI-compatible, and scripted implementations; model list; connection test; privacy preference on OpenRouter requests
- [x] R04 The reading: script elements and board text from Yjs documents, labels, budget against the model's context length, the `read` summary (FR-011, FR-013, FR-014)
- [x] R05 References: label validation and Yjs relative positions (plan R3)
- [x] R06 Ask endpoint with streaming, references, stop on disconnect, usage, limit (US2)
- [x] R07 Notes endpoint: structured notes, anchors, written through the real-time server, no repeats of resolved or dismissed notes, no duplicates under concurrency (US3)
- [x] R08 Suggest endpoint: alternatives, rewrite, continue, as script elements (US4)
- [x] R09 Interview endpoint (US5)
- [x] R10 Describe and transcribe endpoints, writing to board documents (US6)
- [x] R11 Coverage endpoint (US7)
- [x] R12 Failure handling: unreachable, declined, key rejected, limit, too long (FR-042, FR-043); ten prompt-injection tests (SC-011); tests that nothing is sent when the switch is off (SC-010)
- [x] R13 The project archive includes Reader notes

**Client foundation (`apps/web/src/features/reader/`, `features/admin/ReaderSettings.tsx`)**

- [x] R20 `pencil` and `pencil-tint` tokens; the glasses icon button in the Script toolbar and on the Desk; `Mod-J`
- [x] R21 Typed client and server-sent-event reader with stop
- [x] R22 The right-hand panel with Scene and Reader tabs, following the margin's layout rules; the Desk panel
- [x] R23 Consent and state: not connected, off for this project, on; the turn-on sentence; the header menu (US1)
- [x] R24 Admin Reader section: provider, key, model picker, test, usage, limit (US1)
- [x] R25 Ask: conversation, streaming text, reference chips, jump and highlight, what was read, stop, new conversation, kept in IndexedDB (US2)
- [x] R26 The focus-mode ask field
- [x] R27 Every failure sentence from DESIGN.md "When it goes wrong"

## Wave B: page features and Desk features, in parallel

**Page features (`features/reader/notes/`, `features/reader/pencil/`)**

- [x] R30 Notes list in the panel, grouped by scene, with kinds, resolve, dismiss, show resolved, detached (US3)
- [x] R31 Pencil strokes in the sheet's margin, with popover and selection in the panel
- [x] R32 The blue-pencil popover on `Mod-Shift-J`, the toolbar's Blue pencil, and `Mod-J` with a selection: actions and instruction field (US4)
- [x] R33 Suggestions as decorations beneath the text, alternatives, accept, discard, try again, discard on edit; never in the document, never seen by others

**Desk, interview, coverage (`features/reader/interview/`, `desk/`, `coverage/`)**

- [x] R40 Interview from a frame's tab and from the margin; built-from line; answers set as script; keep as a note (US5)
- [x] R41 Describe an image and describe all, with progress and stop; description in document view and as alternative text; editable (US6)
- [x] R42 Transcribe, shown only when available; transcript card joined to the audio card (US6)
- [x] R43 Coverage from the Export menu; the report dialog; download as PDF and Markdown; pin to a board (US7)

## Wave C: end-to-end tests, proof, and documents

- [x] R50 End-to-end tests for each user story against the scripted model
- [x] R51 Proof per DESIGN.md: six window sizes, both themes, contrast including `pencil`, keyboard, reduced motion, on every Reader screen
- [x] R52 Look at every Reader screen against DESIGN.md and fix what does not match
- [ ] R53 `scripts/reader-eval.ts`: the quality targets (SC-004 to SC-006, SC-011) against a real model, with sample scripts and planted problems; run by hand (written, and its mechanics checked against the scripted model; not yet run against a real model, so the targets are unmeasured)
- [x] R54 Documents: readme, self-hosting (connecting a model), roadmap, changelog, DESIGN.md kept in step
