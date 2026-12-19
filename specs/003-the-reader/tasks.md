# Tasks: The Reader

**Sources of truth**: `spec.md` (behaviour), `DESIGN.md` section "The Reader" (interface),
`contracts/reader.md` (the agreement between server and client), `plan.md` (decisions).

**Rules for every task**: tests first, using the scripted model; no behaviour removed; `bun run
check`, `bun run test`, and `bun run e2e` pass at the end of each wave; with no model connected,
every existing test still passes unchanged.

## Wave A: two agents in parallel

**Server (`packages/shared/src/reader.ts`, `apps/server/src/reader/`, `apps/server/tests/reader-*`)**

- [ ] R01 `packages/shared/src/reader.ts` first: schemas and types for every request, response, event, reference, note, and the stateless message in the contract
- [ ] R02 Migration and settings: `reader_settings`, project switch columns, `reader_usage`; key encryption; admin routes; project switch routes with broadcast (US1)
- [ ] R03 `ReaderModel` interface with OpenRouter, OpenAI-compatible, and scripted implementations; model list; connection test; privacy preference on OpenRouter requests
- [ ] R04 The reading: script elements and board text from Yjs documents, labels, budget against the model's context length, the `read` summary (FR-011, FR-013, FR-014)
- [ ] R05 References: label validation and Yjs relative positions (plan R3)
- [ ] R06 Ask endpoint with streaming, references, stop on disconnect, usage, limit (US2)
- [ ] R07 Notes endpoint: structured notes, anchors, written through the real-time server, no repeats of resolved or dismissed notes, no duplicates under concurrency (US3)
- [ ] R08 Suggest endpoint: alternatives, rewrite, continue, as script elements (US4)
- [ ] R09 Interview endpoint (US5)
- [ ] R10 Describe and transcribe endpoints, writing to board documents (US6)
- [ ] R11 Coverage endpoint (US7)
- [ ] R12 Failure handling: unreachable, declined, key rejected, limit, too long (FR-042, FR-043); ten prompt-injection tests (SC-011); tests that nothing is sent when the switch is off (SC-010)
- [ ] R13 The project archive includes Reader notes

**Client foundation (`apps/web/src/features/reader/`, `features/admin/ReaderSettings.tsx`)**

- [ ] R20 `pencil` and `pencil-tint` tokens; the glasses icon button in the Script toolbar and on the Desk; `Mod-J`
- [ ] R21 Typed client and server-sent-event reader with stop
- [ ] R22 The right-hand panel with Scene and Reader tabs, following the margin's layout rules; the Desk panel
- [ ] R23 Consent and state: not connected, off for this project, on; the turn-on sentence; the header menu (US1)
- [ ] R24 Admin Reader section: provider, key, model picker, test, usage, limit (US1)
- [ ] R25 Ask: conversation, streaming text, reference chips, jump and highlight, what was read, stop, new conversation, kept in IndexedDB (US2)
- [ ] R26 The focus-mode ask field
- [ ] R27 Every failure sentence from DESIGN.md "When it goes wrong"

## Wave B: two agents in parallel

**Page features (`features/reader/notes/`, `features/reader/pencil/`)**

- [ ] R30 Notes list in the panel, grouped by scene, with kinds, resolve, dismiss, show resolved, detached (US3)
- [ ] R31 Pencil strokes in the sheet's margin, with popover and selection in the panel
- [ ] R32 The blue-pencil popover on `Mod-J` with a selection: actions and instruction field (US4)
- [ ] R33 Suggestions as decorations beneath the text, alternatives, accept, discard, try again, discard on edit; never in the document, never seen by others

**Desk, interview, coverage (`features/reader/interview/`, `desk/`, `coverage/`)**

- [ ] R40 Interview from a frame's tab and from the margin; built-from line; answers set as script; keep as a note (US5)
- [ ] R41 Describe an image and describe all, with progress and stop; description in document view and as alternative text; editable (US6)
- [ ] R42 Transcribe, shown only when available; transcript card joined to the audio card (US6)
- [ ] R43 Coverage from the Export menu; the report dialog; download as PDF and Markdown; pin to a board (US7)

## Wave C: one agent

- [ ] R50 End-to-end tests for each user story against the scripted model
- [ ] R51 Proof per DESIGN.md: six window sizes, both themes, contrast including `pencil`, keyboard, reduced motion, on every Reader screen
- [ ] R52 Look at every Reader screen against DESIGN.md and fix what does not match
- [ ] R53 `scripts/reader-eval.ts`: the quality targets (SC-004 to SC-006, SC-011) against a real model, with sample scripts and planted problems; run by hand
- [ ] R54 Documents: readme, self-hosting (connecting a model), roadmap, changelog, DESIGN.md kept in step
