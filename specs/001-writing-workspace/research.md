# Research: Scene Version One

Each entry records a decision, why it was made, and what was turned down.

## R1. Package manager and runtime

- **Decision**: Bun workspaces for installing and running scripts. Node 26 runs the server.
  Vitest runs all tests on Node.
- **Rationale**: Bun is already installed on the development machine and pnpm is not. The server
  runs on Node because Hocuspocus and Better Auth are developed and tested against Node; tests run
  on the same runtime as production.
- **Alternatives**: pnpm + Turborepo (needs a new global install). Bun as server runtime
  (WebSocket and crypto compatibility with Hocuspocus is unverified). `bun test` (would run
  server tests on a different runtime than production).

## R2. Concurrent editing model

- **Decision**: Yjs documents synced through Hocuspocus, mounted in the same Node process as the
  HTTP API. One document per script (`script.<projectId>`) and one per board (`board.<boardId>`).
  Document state is stored as a binary blob in Postgres.
- **Rationale**: Covers FR-024 to FR-027 and FR-009 with a mature library: merge without loss,
  presence, offline edits, and undo scoped to the local user.
- **Alternatives**: Operational transform with a custom server (far more code). Last-write-wins
  saves (loses text, fails FR-024). Automerge (weaker editor bindings).

## R3. Script editor

- **Decision**: Tiptap on ProseMirror. The document is a flat list of block nodes, one node type
  per script element: `sceneHeading`, `action`, `character`, `dialogue`, `parenthetical`,
  `transition`, `shot`. Marks: `bold`, `italic`, `underline`. Tab and Enter cycle element types
  following the conventions of established screenwriting tools.
- **Rationale**: A typed block per element makes keyboard element switching, layout by format, and
  Fountain conversion direct. Tiptap's Yjs binding is the most widely used.
- **Alternatives**: CodeMirror with plain Fountain text (element switching by keyboard and
  WYSIWYG layout are harder; cursors in collaborative plain text are fine but layout is not).
  A custom contenteditable (no).

## R4. Fountain handling

- **Decision**: Write our own parser and serialiser in `@scene/script`. Scene's own element set
  round-trips exactly. The serialiser emits Fountain forcing prefixes (`.`, `@`, `!`, `>`) when
  plain text would be auto-detected as the wrong element. Fountain constructs with no Scene
  element (notes, sections, synopses, boneyard, lyrics, centred text, page breaks) are imported
  as action elements holding their original text, so nothing the writer typed is lost. Dual
  dialogue is imported as two consecutive speeches.
- **Rationale**: FR-045 needs an exact round trip, which existing JavaScript Fountain libraries
  do not promise. The format is small.
- **Alternatives**: `fountain-js` (parses to HTML tokens, lossy on the way back).

## R5. Page count and PDF

- **Decision**: A layout module in `@scene/script` wraps elements into fixed-width Courier lines
  using each format's margins and breaks them into pages (55 lines per page for film). The
  on-screen page count uses this as an estimate. PDF export runs the same layout and draws the
  lines with pdf-lib using the PDF standard Courier font. PDF export runs in the browser.
- **Rationale**: Courier is fixed width, so layout is arithmetic and needs no browser. One layout
  function serves both the estimate and the export. Running export in the browser needs no
  server-side rendering stack, and viewers can already read the content they export.
- **Alternatives**: Headless browser printing on the server (heavy container, slow). CSS paged
  media in the editor (not reliable across browsers).

## R6. The Desk

- **Decision**: `@xyflow/react` (React Flow) for the pannable, zoomable surface with one custom
  node per item type. Freehand strokes are captured as points and rendered to SVG paths with
  perfect-freehand. Items live in a Yjs map inside the board document. Text item content is a
  `Y.Text` shared by the board view and the document view.
- **Rationale**: Both libraries are MIT. React Flow provides pan, zoom, selection, multi-select,
  and virtualised rendering. Sharing one `Y.Text` between the two views satisfies FR-034 with no
  sync code.
- **Alternatives**: tldraw (best canvas, but its licence requires a key for production use,
  which conflicts with an open-source self-hosted product). Excalidraw (hard to embed custom
  cards such as audio players).

## R7. Where characters live

- **Decision**: Characters are rows in Postgres with a unique lower-cased name per project. The
  board holds a `character` frame item that references the row. Other clients learn of changes
  through a Hocuspocus stateless message and refetch.
- **Rationale**: FR-037 (unique names) is a constraint a database enforces and a CRDT cannot.
- **Alternatives**: Characters inside a Yjs document (two offline users could create the same
  name).

## R8. Accounts

- **Decision**: Better Auth with email and password and its admin plugin, using the Drizzle
  adapter. The first user is made admin in a user-creation hook. Invite-only mode is enforced in
  the same hook: sign-up is refused unless the request carries a valid project invitation token
  in the `X-Scene-Invite` header. Admin-issued reset links are single-use tokens stored hashed.
- **Rationale**: Runs entirely on the instance, no outside service, MIT licensed.
- **Alternatives**: Lucia (deprecated). Hand-rolled sessions (security risk for no gain).
  Keycloak or similar (a second service to run, against Principle IV).

## R9. Link cards

- **Decision**: A pasted address becomes a link card whose title defaults to the host name and
  can be edited by the writer. The server does not fetch the linked page.
- **Rationale**: Fetching arbitrary addresses from the server opens a server-side request
  forgery hole and is an outbound call the admin did not configure (Principle II).
- **Alternatives**: Server-side title fetch with an allow-list (more code and risk for a small
  gain).

## R10. Access changes on open sessions

- **Decision**: When a membership is removed or changed, the server closes that user's real-time
  connections to the project's documents (or flips them to read-only) and sends an
  `access-changed` stateless message. The client refetches its role.
- **Rationale**: Meets FR-021 within a second without polling.

## R11. Self-hosting

- **Decision**: One image built from one Dockerfile serves API, sync, and the static web client.
  `docker-compose.yml` runs it with Postgres and two named volumes. If `AUTH_SECRET` is not set,
  the server generates one on first start and stores it in the data volume.
- **Rationale**: SC-001 asks for one command with nothing to edit first.
- **Alternatives**: Separate web container behind a reverse proxy (more parts, no benefit at this
  scale).

## R12. Database in development and tests

- **Decision**: The server picks its driver from `DATABASE_URL`. With a `postgres://` address it
  uses postgres.js. With none it uses PGlite, in memory for tests and on disk under
  `DATA_DIR/pg` for local development.
- **Rationale**: Tests and local runs need no Docker and no database install. The same Drizzle
  schema and migrations run on both.

## R13. Offline

- **Decision**: Each open Yjs document is mirrored to IndexedDB with y-indexeddb. The Hocuspocus
  provider reconnects on its own. The status area shows one of: saved, saving, offline with
  unsent changes. If authentication fails on reconnect, local changes are not sent, the writer is
  told why, and they are offered a Fountain download of their local copy.
- **Rationale**: FR-026, FR-027, and the two offline edge cases in the spec.
