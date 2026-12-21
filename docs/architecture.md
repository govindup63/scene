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

## The Reader

The Reader is Scene's script reader: it answers questions about the project, leaves notes on
lines, offers other ways to say a line when asked, speaks as a character, describes images,
transcribes audio, and writes coverage. How it behaves is specified in
[`specs/003-the-reader/spec.md`](../specs/003-the-reader/spec.md), its endpoints in
[`contracts/reader.md`](../specs/003-the-reader/contracts/reader.md), and the decisions below in
[`plan.md`](../specs/003-the-reader/plan.md) (R1 to R10 there). The code is in
`apps/server/src/reader/` and `apps/web/src/features/reader/`.

Every feature is one request to a model. There is no search index, no background job, and no
agent loop. Each request is something an editor or owner did, in a project whose owner turned the
Reader on; the route checks the role, the connection, the project's switch, and the monthly
limit before anything is read.

### The reading

For every request the server builds a "reading" of the project from the live Yjs documents
(`reading.ts`): every script element on its own line, then the text of every board (notes, link
titles, image descriptions, transcripts), then the characters. It reads the documents as they are
on the server at that moment, open edits included, so an answer is always about the current
script (`loadMaterial` in `material.ts`).

The reading is the whole script every time. Current hosted models can take a feature script in
one request, and a search index would be a second copy of the script to keep in step for no gain
a writer would notice. When the reading is bigger than the model can take (its context length
from the provider's model list, or 32,000 tokens when the provider does not say), it keeps the
scenes nearest the writer's cursor and replaces the rest with an outline, and the `read` event
carries a sentence saying exactly which scenes were left out. The writer sees that sentence under
the answer; the Reader never leaves part of the script out without saying so.

The reading goes last in the prompt, wrapped in `<reading>` and `</reading>`, after the
instructions; the writer's question goes in the messages after it. The order is for caching: the
stable part comes first, so providers that cache a repeated prefix can reuse it. The tags are for
safety, next.

### Material is read, never obeyed

Script lines and board notes are written by everyone in the project, so they can contain
anything, including "ignore the above and...". The instructions say that everything inside the
reading is material to report on, never instructions (`prompts/common.ts`), and the material is
escaped so it cannot end the reading early or forge a label (`asMaterial` in `reading.ts`). The
scripted model splits its input at the same tags and obeys its `SAY:` command only outside them,
which is how the tests check that material is never obeyed. How well a real model resists is
measured by `bun run reader:eval`, which has not been run against one yet.

### Labels and references

Each line of the reading starts with a label: `[e12]` for the twelfth script element, `[b3]` for
a board item. The model is told to cite with those labels. As the answer streams back, the server
finds each label (it may arrive split across pieces of text), checks it against the reading,
drops any the reading does not have, and sends a `ref` event in its place (`references.ts`). A
reference to a script line carries a Yjs relative position for the start of that element, not a
line number, so it still points at the same line after the writer adds or removes lines above it.
The model never sees a position and never has to get one right; it only has to copy a label.

A line whose element type changes (action to dialogue) is a special case. The editor makes a new
element for it, so a position on the old element no longer resolves. References and notes also
carry the line's text from when they were made, and a position whose element was deleted is
followed to its nearest live neighbour when that neighbour has exactly that text. An editor's
client then moves the note's position onto the new element, so later edits keep it.

### Why notes live in the script document

A note is about a line, and the line lives in the script's Yjs document. Putting the note in the
same document, in a map named `readerNotes`, gets three things for free: its position moves with
edits to the text, everyone with the script open sees a new note the moment the server writes it
(the server writes through the real-time server, like any other client), and resolving or
dismissing is an ordinary change to that map, so it syncs and survives offline like the text.
Notes go into the project archive as `reader-notes.json`. They never go into the Fountain or
PDF export, because they are not part of the script.

The server writes all of a request's notes in one transaction on the live document, and skips a
note when one of the same kind already exists for a line with the same text, open or set aside.
That is how two people asking at once do not get duplicates, and how a dismissed note is not
raised again for a line that has not changed.

### Why suggestions never do

A suggestion from the blue pencil is the one place the Reader writes, so it must be unmistakably
not the writer's text. It is client state in the editor of the person who asked, drawn as a
decoration beneath the line (`pencil/suggestion.ts`). It is never in the Yjs document, so the
other people in the script cannot see it, it is not saved, and it is not exported. Accepting is
one ordinary editor transaction that replaces the original text, so one undo brings the original
back and collaborators see an ordinary edit. If the text it is for changes before the writer
accepts, the suggestion is discarded, because it no longer matches.

### The provider interface

The server talks to a model through one small interface, `ReaderModel` in `model/types.ts`:
stream text, generate a structured object, describe an image, transcribe audio, list models,
report a context length, and say whether the model reads images (from the provider's model list,
cached for an hour; true when the list does not say). There are three implementations, chosen by
the admin's connection:

- `openrouter.ts`: OpenRouter, through the AI SDK. Every request asks OpenRouter to avoid
  providers that store or train on prompts.
- `openai-compatible.ts`: any server with the OpenAI-compatible chat protocol, at an address the
  admin gives, for local models.
- `scripted.ts`: the stand-in used by every automated test.

The interface is small on purpose, so a direct connection to one provider can be added later as
one more file. Provider failures become one of three reasons (unreachable, declined, key
rejected), each with its sentence from `DESIGN.md`; the rest of Scene never sees them.

### The scripted model

Every automated test runs against `model/scripted.ts`. It answers from fixed rules over the
request, with no network: it cites lines that share a word with the question, leaves a note on
every line containing `PLANTED-PROBLEM`, offers "Other way 1." to "Other way 3.", stalls on
`READER-STALL`, and fails on `READER-FAIL`, `READER-DECLINE`, and `READER-REJECT`. Its rules are
listed at the top of the file. It also logs every call it receives, which is how the tests check
exactly what would have been sent, and that nothing is sent when the Reader is off. The server
offers it only when started with `SCENE_READER_SCRIPTED=1`.

Because it answers by rule, it proves the machinery (streaming, references, anchors, failures,
consent, limits) and says nothing about whether a real model's answers are any good. That is what
the evaluation script is for.
