# Contract: the Reader

Everything here is under `/api`, uses the session cookie, and returns errors in the existing shape
`{ "error": { "code", "message" } }`. New error codes: `reader_not_connected` (409),
`reader_off` (409, the project's switch is off), `reader_limit` (429), `reader_unavailable` (502,
provider unreachable or failed), `reader_declined` (422), `reader_too_long` is not an error (see
`read` below). Schemas and types live in `packages/shared/src/reader.ts`.

## Roles

| Action | viewer | editor | owner | admin |
|---|---|---|---|---|
| See the project's Reader state; read notes | yes | yes | yes | |
| Ask, notes, suggest, interview, describe, transcribe, coverage; resolve or dismiss notes | no | yes | yes | |
| Turn the Reader on or off for the project | no | no | yes | |
| Connect a model, see usage, set the limit | | | | yes |

## Instance

| Method and path | Who | Body | Response |
|---|---|---|---|
| GET `/api/reader` | signed in | | `{ connected, providerLabel, model, transcription, images }` |
| GET `/api/admin/reader` | admin | | `{ kind, baseUrl, model, keyLast4, transcriptionModel, monthlyTokenLimit, lastTest: { at, ok, message } or null, scriptedAllowed, keyUnreadable }` |
| PUT `/api/admin/reader` | admin | `{ kind: "openrouter" or "openai_compatible" or null, baseUrl?, apiKey?, model?, transcriptionModel?, monthlyTokenLimit? }` | same as GET. `apiKey` omitted keeps the saved key; `kind: null` disconnects and deletes the key |
| POST `/api/admin/reader/test` | admin | | `{ ok, message }`; sends one tiny request to the model |
| GET `/api/admin/reader/models` | admin | | `{ models: [{ id, name, contextLength, acceptsImages, acceptsAudio }] }` from the provider |
| GET `/api/admin/reader/usage` | admin | | `{ months: [{ month: "2026-12", inputTokens, outputTokens, requests }] }` |

`kind` values: `openrouter` (base address fixed), `openai_compatible` (admin supplies `baseUrl`;
key optional), and, only when the server runs with `SCENE_READER_SCRIPTED=1`, `scripted`.

`providerLabel` is "OpenRouter" or the host of `baseUrl`. The key is never returned.

## Project switch

| Method and path | Minimum role | Body | Response |
|---|---|---|---|
| GET `/api/projects/:id/reader` | viewer | | `{ connected, enabled, canUse, providerLabel, model, destination, transcription, images, enabledBy: { name } or null }` |
| PUT `/api/projects/:id/reader` | owner | `{ enabled }` | same as GET |

`destination` is the sentence fragment the consent line uses, for example "OpenRouter, which
passes it to the provider of the model you chose" or "the model at 192.168.1.20".
A change is broadcast to the project's open documents as the stateless message
`{"type":"reader-changed"}`.

## Streaming endpoints

Each is `POST`, minimum role editor, and answers `text/event-stream`. Each event is one line
`data: <json>`. The stream always ends with `done` or `error`. Closing the request stops the
model and is how Stop works.

Events shared by all:

| Event | Shape | Meaning |
|---|---|---|
| `read` | `{ type: "read", pages, scenes, boards, images, transcripts, left_out: string or null }` | What the Reader read. First event. `left_out` is a sentence when something did not fit |
| `text` | `{ type: "text", delta }` | Text to append |
| `ref` | `{ type: "ref", ref }` | A reference, in place in the text |
| `done` | `{ type: "done", usage: { inputTokens, outputTokens } }` | Finished |
| `error` | `{ type: "error", code, message }` | Stopped; what came before is partial |

A `ref` is one of:

- `{ kind: "script", anchor, sceneNumber, label, quote }` where `anchor` is a Yjs relative position
  (JSON) for the start of the element in the script document's `content` fragment, `label` is
  the chip text such as `Sc. 12` or `Sc. 12, MEERA`, and `quote` is the element's text when the
  reference was made (optional in the schema, since references kept from before it was added
  lack it).
- `{ kind: "board", boardId, itemId, label }` where `label` is the item's first words.

### POST `/api/projects/:id/reader/ask`

Body: `{ messages: [{ role: "user" or "reader", content }], at?: { anchor } }`. `at` is the
writer's cursor, used only to decide what to keep if the script does not fit.
Events: `read`, then `text` and `ref` interleaved, then `done`.

### POST `/api/projects/:id/reader/suggest`

Body: `{ mode: "alternatives" or "rewrite" or "continue", instruction?, from: { anchor }, to: { anchor } }`.
`from` and `to` bound the text to work on (equal for `continue`).
Events: `read`, then one or more `{ type: "suggestion", index, elements }` where `elements` is an
array of script elements (`@scene/script` `ScriptElement`), sent whole when each alternative is
complete, then `done`. `alternatives` yields three; the others yield one.

### POST `/api/projects/:id/reader/interview`

Body: `{ characterId, messages: [{ role: "user" or "character", content }] }`.
Events: `{ type: "built", notes, lines }` first, then `text`, then `done`. If there is nothing to
build from, the response is `error` with code `reader_nothing_to_read`.

### POST `/api/projects/:id/reader/coverage`

Events: `read`, then `{ type: "section", name }` where `name` is one of `logline`, `synopsis`,
`works`, `needs_work`, `questions`, each followed by its `text` and `ref` events, then `done`. A
script under one page answers `error` with code `reader_nothing_to_read`.

## Non-streaming endpoints

| Method and path | Body | Response |
|---|---|---|
| GET `/api/projects/:id/reader/notes` (viewer) | | `{ open }`: how many notes in the script document are open, for the Desk, where the script is not open |
| POST `/api/projects/:id/reader/notes` | `{ scope: "scene" or "script", at?: { anchor } }` | `{ created, read }` where `read` has the same fields as the `read` event. Notes are written into the script document; clients see them through sync |
| POST `/api/projects/:id/reader/describe` | `{ boardId, itemId }` | `{ description }`; also written to the item |
| POST `/api/projects/:id/reader/transcribe` | `{ boardId, itemId }` | `{ transcriptItemId }`; a text item is added beside the audio item with an arrow from the audio item to it |

## Data written to Yjs documents

Script document, map `readerNotes`, keyed by note id:

| Key | Type | Notes |
|---|---|---|
| id | string | |
| kind | `continuity`, `character`, `setup_payoff`, `clarity` | |
| text | string | the note |
| quote | string | the text it refers to, at the time |
| anchor | Yjs relative position (JSON) | start of the element it is about |
| lineHash | string | hash of that element's text, used to avoid raising a dismissed note again |
| status | `open`, `resolved`, `dismissed` | changed by any editor or owner, from the client |
| askedBy | `{ id, name }` | |
| createdAt | ISO time | |

A note whose anchor no longer resolves to an element is detached; that is computed, not stored.

Board documents: an image item gains `description` (string) and `describedBy` (`reader` or
`writer`). A text item gains `source` (`transcript`, `interview`, or `coverage`), and for a
transcript, `sourceItemId`.

## Database

- `reader_settings` (one row): `kind`, `base_url`, `model`, `api_key_encrypted`, `key_last4`,
  `transcription_model`, `monthly_token_limit`, `last_test_at`, `last_test_ok`,
  `last_test_message`.
- `projects`: `reader_enabled` (default false), `reader_enabled_by`, `reader_enabled_at`.
- `reader_usage`: `id`, `project_id` (null for a test), `user_id`, `feature`, `model`,
  `input_tokens`, `output_tokens`, `created_at`.

## The scripted model

With `kind: "scripted"`, the model returns canned output chosen by simple rules over the request,
so tests are deterministic: it can cite given labels, produce a fixed set of notes for a scene
that contains a marker phrase, return three alternatives, and fail or decline on marker phrases.
Its rules are documented at the top of `apps/server/src/reader/model/scripted.ts`.

## Clarifications from the server build

These settle points the contract above left open. The server implements them; clients must match.

- **Where errors appear.** Checks made before a request starts are ordinary JSON errors with a
  status: role (403 or 404), `reader_not_connected` (409), `reader_off` (409), `reader_limit`
  (429), a bad body or an anchor that no longer exists (400). Once a stream has started, a
  failure is an `error` event. `reader_nothing_to_read` is a 200 stream holding only an `error`
  event. For notes, describe, and transcribe, a model failure is 502 `reader_unavailable` or 422
  `reader_declined`.
- **Messages are the server's.** A rejected key and an unreachable provider both use
  `reader_unavailable`; only `message` differs, and it is the sentence from `DESIGN.md`. Clients
  show the server's `message` for `reader_unavailable`, `reader_declined`, and `reader_limit`.
- **Mid-answer changes.** A stream ends with `error` code `forbidden` or `reader_off` if the
  writer loses access or the owner turns the Reader off while it is being written.
- **Admin settings.** `PUT /api/admin/reader` always needs `kind`. `transcriptionModel` and
  `monthlyTokenLimit` take null to clear. Changing `kind` drops the saved key, address, and
  model. Saving does not test the connection. The model list works before a model is chosen.
- **Null when not connected.** `providerLabel`, `model`, and `destination` are null with no
  connection. The scripted kind is labelled "Scripted".
- **Reference labels** are `Sc. N`, `Sc. N, NAME`, or `Before Sc. 1` with `sceneNumber: null`.
- **Notes are nested maps.** Each entry of `readerNotes` is a `Y.Map`, so `status` can change on
  its own. `anchor` and `askedBy` are plain values inside it.
- **Detached is computed.** A deleted element's anchor resolves to its neighbour, not to nothing.
  To tell, resolve the anchor to an index, make a fresh relative position there, and compare its
  `item` id with the anchor's (`isAnchorLive` in `apps/server/src/reader/reading.ts`).
- **One note per kind per unchanged line**, whatever its status, is how repeats are avoided.
- **Suggestions.** When `from` and `to` are inside one element and cover part of its text, each
  suggestion is one element whose text replaces only the selected words. Otherwise the elements
  replace whole elements from `from` to `to`.
- **Transcripts** are placed 60 px to the right of the audio card, 240 by 160, with an Ink arrow
  from the audio card. Transcribing with no transcription model is 409 `reader_not_connected`.
- **The archive** gains `reader-notes.json` when the project has notes.
- **Usage** rows outlive their project, and the limit counts input plus output tokens per UTC
  calendar month.
- **Images.** `images` is false only when the connected model is known not to read images: its
  entry in the provider's model list says so. Clients then offer no Describe and no Describe all
  images. OpenAI-compatible servers do not say what a model takes, so their models list
  `acceptsImages: null` and `images` stays true. The list is cached for an hour per model; a
  list that cannot be fetched counts as true and is asked for again next time.
- **A key that can no longer be read.** The saved key is encrypted with a key made from
  `AUTH_SECRET`. If that secret changes, the key cannot be decrypted: the instance counts as not
  connected (`reader_not_connected` for every request, never a server error),
  `keyUnreadable` is true in the admin settings, and the connection test says the key must be
  entered again. Saving a new key clears it.
- **`scriptedAllowed`** in the admin settings is true when the server runs with
  `SCENE_READER_SCRIPTED=1`, so the admin page offers the scripted kind only where saving it would
  work.
- **A line whose element type changes.** The editor makes a new element when a line's type
  changes (action to dialogue), so an anchor on the old element no longer resolves. A note or a
  reference is still on its line when the nearest live neighbour of its deleted element has
  exactly its `quote`: `noteLineIndex` in `apps/server/src/reader/reading.ts` and
  `resolveAnchor` in `apps/web/src/features/reader/ask/references.ts`. An editor's or owner's
  client then writes a fresh `anchor` into the note, so later edits to the line keep it.
- **A usage row that cannot be written** does not fail the request: the answer is already paid
  for, so it is kept, and the server logs "Reader usage was not recorded" with the project,
  user, feature, model, and token counts, so an admin can see what the month's total missed.
