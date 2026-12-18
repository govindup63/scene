# Contract: Real-time sync

WebSocket endpoint: `/collab` (Hocuspocus protocol). Same origin as the API, so the browser sends
the session cookie on the upgrade request. The provider must pass a non-empty `token` for the
server's authentication hook to run; the client passes the literal string `cookie`.

## Document names

| Name | Content |
|---|---|
| `script.<projectId>` | the script; see data-model.md |
| `board.<boardId>` | one board; see data-model.md |

Any other name is refused.

## Authentication

On connect the server reads the session from the request cookie, resolves the document's project,
and looks up the caller's membership.

| Caller | Result |
|---|---|
| no session, disabled account, not a member, unknown document | connection refused |
| viewer | connected read-only; updates from this connection are dropped |
| editor, owner | connected read-write |

## Persistence

The server stores the full document state in `ydocs` (debounced, at most 2 seconds after the last
change, and on last disconnect). A document that does not exist yet starts empty.

## Stateless messages, server to client

JSON strings sent to every connection of every open document in the affected project.

| Message | Sent when | Client does |
|---|---|---|
| `{"type":"characters-changed"}` | a character is created, renamed, or deleted | refetch characters |
| `{"type":"boards-changed"}` | a board is created, renamed, reordered, or deleted | refetch boards |
| `{"type":"members-changed"}` | a membership or invitation changes | refetch members |
| `{"type":"access-changed","userId":"..."}` | that user's role changed or they were removed | that user refetches their role; the server also closes or downgrades their connections |
| `{"type":"project-deleted"}` | the project is deleted | leave the project; offer a Fountain download of the local script copy |

## Awareness

Each client sets `user: { id, name, color }`. Color is derived from the user id so it is stable.

## Client behaviour

- Each open document is also stored in IndexedDB (y-indexeddb) under its document name.
- Status shown to the writer: `saved` (connected, no unsynced changes), `saving` (connected,
  unsynced changes), `offline` (disconnected; a count or flag for unsent changes).
- If authentication fails on reconnect, the client stops syncing that document, says why, and
  offers a Fountain download of the local copy.
