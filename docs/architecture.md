# How Scene fits together

This is an explanation: what the pieces are, how they talk, and why they are built that way.
It is for people who want to change Scene and need a map first. The individual decisions, with
the alternatives that were turned down, are written up in
[`specs/001-writing-workspace/research.md`](../specs/001-writing-workspace/research.md); this page
links to them by number (R1, R2, and so on) instead of repeating them.

## One process

A running Scene is one Node process. It holds three things on one port:

- the HTTP API under `/api` (Hono, with Better Auth mounted at `/api/auth`);
- the real-time endpoint at `/collab`, a WebSocket that speaks the Hocuspocus protocol;
- the built web client, for every other address.

`apps/server/src/server.ts` creates one Node HTTP server. Ordinary requests go to the Hono app.
Upgrade requests for `/collab` go to Hocuspocus, and upgrades for any other path are closed. The
Docker image is this process plus the built client; `docker-compose.yml` adds Postgres next to it.

```mermaid
flowchart LR
    subgraph Browser
        UI["React client<br/>(apps/web)"]
        IDB[("IndexedDB<br/>copy of each open doc")]
    end
    subgraph Server["Node process (apps/server)"]
        API["Hono API<br/>/api"]
        AUTH["Better Auth<br/>/api/auth"]
        HP["Hocuspocus<br/>/collab"]
        STATIC["Built client<br/>apps/web/dist"]
    end
    PG[("Postgres<br/>or PGlite")]
    FILES[("DATA_DIR/files")]

    UI -- "HTTP + session cookie" --> API
    UI -- "HTTP" --> AUTH
    UI -- "WebSocket + session cookie" --> HP
    UI --> IDB
    STATIC --> UI
    API --> PG
    AUTH --> PG
    HP -- "ydocs table" --> PG
    API --> FILES
```

Why one process: the brief for self-hosting is one command and nothing to configure (constitution,
principle IV), and at the scale Scene is built for (tens of users, about ten people in one
document) a second service would add parts without adding anything a writer notices. See R11 for
the image and R2 for running Hocuspocus inside the API process.

When `DATABASE_URL` is empty, the database is PGlite, Postgres compiled to WebAssembly and run
inside the same process. Tests use it in memory and development uses it on disk, so neither needs
a database server. The same Drizzle schema and migrations run on PGlite and on Postgres (R12).

## Two kinds of data

Scene stores two kinds of thing, and they live in different places for different reasons.

Relational rows in Postgres: accounts and sessions, instance settings, projects, memberships and
roles, invitations, reset links, the list of boards, characters, and uploaded file records. These
are things with rules a database enforces well: a project always has an owner, a character name is
unique in its project, an invitation token is used once. Two writers offline cannot both create
"ARJUN", because the unique index refuses the second one (R7). The full table list is in
[`data-model.md`](../specs/001-writing-workspace/data-model.md).

Yjs documents: the script and the content of each board. These are the things several people edit
at the same moment, character by character, sometimes offline. A Yjs document is a CRDT: every
client can apply edits in any order and all of them end up with the same result, with no edit
lost and no locking (R2). There is one document per script, named `script.<projectId>`, and one
per board, named `board.<boardId>`. The server keeps each one's full state as a binary blob in the
`ydocs` table.

The split means each side does what it is good at. Free text and board positions merge without
any merge code. Everything that needs a constraint or a permission check is a row behind the API.

## How a keystroke travels

Say Asha and Ben both have the same script open, and Asha types a letter.

```mermaid
sequenceDiagram
    participant A as Asha's editor
    participant AI as Asha's IndexedDB
    participant S as Hocuspocus (server)
    participant DB as ydocs table
    participant B as Ben's editor

    A->>A: ProseMirror transaction, mirrored into the Y.Doc by y-prosemirror
    A->>AI: Yjs update saved locally (y-indexeddb)
    A->>S: Yjs update over the /collab WebSocket
    S->>S: Applied to the server's copy (dropped if Asha is a viewer)
    S->>B: Update sent to every other connection on the document
    B->>B: Applied to Ben's Y.Doc, ProseMirror redraws
    S-->>DB: Full state stored, 2 s after the last change (at most 10 s)
```

In more detail:

1. The Page is a Tiptap editor (ProseMirror underneath). Tiptap's Collaboration extension binds it
   to the `content` fragment of the script's Y.Doc (`apps/web/src/features/page/PageEditor.tsx`).
   Asha's keystroke becomes a ProseMirror transaction, and y-prosemirror turns that into a small
   Yjs update.
2. `apps/web/src/lib/collab.ts` keeps one session per open document: the Y.Doc, a Hocuspocus
   provider on a shared WebSocket, and a y-indexeddb copy in the browser. The update goes to
   IndexedDB and to the server. If the connection is down, it waits in the Y.Doc and IndexedDB
   and is sent when the connection comes back (R13).
3. On the server, Hocuspocus applies the update to its in-memory copy of the document and sends it
   to every other connection on that document. Ben's provider applies it and his editor redraws.
   Cursors travel the same way through Yjs awareness, which is not stored.
4. Hocuspocus stores the document's full state in `ydocs` 2 seconds after the last change, at the
   latest 10 seconds after the first unsaved one, and when the last person leaves
   (`apps/server/src/realtime/collab.ts`).

Boards work the same way, with the board's Y.Doc instead of the script's.

## Where roles are checked

Every read and write is checked on the server; the browser is never trusted with access
(constitution, principle V). The roles are viewer, editor, and owner, and the table of who may do
what is in [`data-model.md`](../specs/001-writing-workspace/data-model.md#roles-and-permissions)
and in code in `packages/shared/src/roles.ts`.

On HTTP, every project route goes through one middleware, `requireRole`
(`apps/server/src/auth/require-role.ts`). It finds the project, looks up the caller's membership,
and answers 404 for a non-member and 403 for a member whose role is too low. Non-members get 404
rather than 403 so they cannot tell whether a project exists.

On the socket, the browser sends its session cookie with the upgrade request. Hocuspocus's
`onAuthenticate` hook resolves the document name to a project, reads the session, and looks up the
membership. Non-members, unknown documents, and signed-out callers are refused. Viewers are
connected read-only, so their updates are dropped. Editors and owners can write.

Roles change while people have documents open. When an owner changes someone's role or removes
them, the server sends an `access-changed` message, closes a removed member's connections, and
flips a changed member's open connections to match the new role (R10). The messages are listed in
[`contracts/realtime.md`](../specs/001-writing-workspace/contracts/realtime.md).

## The script package and the exact Fountain round trip

`packages/script` (`@scene/script`) knows everything about the script as a format, and nothing
about the browser or Node. The server uses it for the archive export; the client uses it for the
editor, import, page count, and PDF.

Fountain is the plain-text screenplay format, and it is what makes "you can take your work out"
(principle II) true. Scene writes its own parser and serialiser instead of using a library,
because none promised an exact round trip (R4). The contract states it as a law:
`parseFountain(serializeFountain(script))` gives back the same script, for every script whose
elements have non-empty, trimmed text. The "round trip law" tests and the fixture tests in
`packages/script/tests/fountain.test.ts` check it. Two things make it hold:

- When plain text would be read back as the wrong element, the serialiser writes Fountain's
  forcing prefixes (`.` for a scene heading, `@` for a character, `!` for action, `>` for a
  transition).
- Fountain constructs Scene has no element for (notes, sections, synopses, boneyard, lyrics,
  centred text) come in as action holding the original text, so nothing the writer typed is lost.

The contract is [`contracts/script-package.md`](../specs/001-writing-workspace/contracts/script-package.md).

## The Page: one document, page breaks as decorations

The script is one continuous ProseMirror document: a flat list of blocks, one node type per
element (`sceneHeading`, `action`, `character`, `dialogue`, `parenthetical`, `transition`, `shot`)
(R3). It is not split into pages.

Pages are computed. `layout()` in `@scene/script` wraps each element into fixed-width Courier
lines using the format's margins and breaks them into pages; Courier is fixed width, so this is
arithmetic (R5). The client runs it on the current text (`apps/web/src/features/page/pagination.ts`)
and draws each break as a ProseMirror widget decoration with the page number
(`sheet-decorations.ts`). Decorations are drawn by each client and are not part of the document.

Why not store pages: where a page breaks depends on every line above it, so one edit on page 3
moves every break after it. If breaks were content, two people typing on different pages would
both be rewriting all the breaks below them, and the Fountain file would fill up with page breaks
that are wrong a minute later. As decorations, they are always correct for the text on screen,
and the stored script holds only what the writer wrote. The same `layout()` drives the PDF export,
so the pages on screen and on paper agree.

## The Desk: items in a Yjs map

A board is a pannable, zoomable surface built on React Flow (R6). Its content is the board's Y.Doc:
one `items` map, keyed by item id, where each item is itself a map with a `type`, a position and
size, and fields for its type. Text notes hold a `Y.Text`, so two people can type in one note and
the board view and the document view edit the same text.

Arrows and character frames are items too, not a separate layer:

- An arrow (`type: "arrow"`) has a `from` and a `to`. Each end is either attached to an item id,
  in which case it follows that item as it moves, or free at a board position.
- A character frame (`type: "character"`) refers to a character row in Postgres by
  `characterRef`. Items dropped inside it get `characterId` set, which is how notes and images
  belong to a character.

Keeping all of them in one map means one sync path and one place to look when something is
wrong. The fields of every item type are in
[`data-model.md`](../specs/001-writing-workspace/data-model.md#board-document-boardboardid).

## Files on disk

Uploads go to local disk under `DATA_DIR/files/<projectId>/<fileId>` (`apps/server/src/storage/local.ts`).
The `files` table holds the original name, the size, and the type, which is detected from the
bytes rather than trusted from the browser. Files are served from `/api/files/<fileId>` behind the
same role check as everything else, and they answer range requests. Board items refer to a
file by id; the bytes are never in a Yjs document.

Storage is three functions (`put`, `get`, `remove`), so an S3-compatible store can be added later
by writing one more implementation. It is not built yet; see [`roadmap.md`](roadmap.md).
