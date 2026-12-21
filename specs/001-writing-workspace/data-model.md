# Data Model: Scene Version One

Two kinds of data: relational rows in Postgres, and Yjs documents (stored in Postgres as binary).

## Relational tables

IDs are text (nanoid or UUID). Timestamps are `timestamptz`. Table and column names are
snake_case; Drizzle fields are camelCase.

### Managed by Better Auth

`user`, `session`, `account`, `verification`, generated from the Better Auth schema. The admin
plugin adds `role` (`"admin"` or `"user"`), `banned`, `ban_reason`, `ban_expires` to `user`.
A disabled account (FR-013) is a banned user. The first user created gets `role = "admin"`.

### instance_settings

One row, `id = 1`.

| Column | Type | Notes |
|---|---|---|
| signup_mode | text | `open` or `invite_only`. Default `open`. |
| max_upload_bytes | bigint | Default 52428800 (50 MB). |

### projects

| Column | Type | Notes |
|---|---|---|
| id | text pk | |
| name | text | 1 to 200 characters |
| format | text | `film`, `tv`, `stage`, `audio` |
| created_by | text fk user | |
| created_at, updated_at | timestamptz | |
| reader_enabled | boolean | Default false. Whether the Reader may read this project (spec 003). |
| reader_enabled_by | text null fk user, set null | the owner who turned it on |
| reader_enabled_at | timestamptz null | |

Deleting a project deletes its memberships, invitations, boards, characters, files (rows and
bytes on disk), and Yjs documents.

### memberships

| Column | Type | Notes |
|---|---|---|
| project_id | text fk projects, cascade | |
| user_id | text fk user, cascade | |
| role | text | `owner`, `editor`, `viewer` |
| created_at | timestamptz | |

Primary key `(project_id, user_id)`. Rule: a project always has at least one owner (FR-022). The
check runs in the same transaction as the change.

### invitations

| Column | Type | Notes |
|---|---|---|
| id | text pk | |
| project_id | text fk projects, cascade | |
| token_hash | text unique | SHA-256 of the token; the token itself is shown once |
| email | text null | when set, only that address may accept |
| role | text | `editor` or `viewer` (owners are made by role change, not invitation) |
| invited_by | text fk user | |
| expires_at | timestamptz | default 7 days |
| accepted_at | timestamptz null | |
| accepted_by | text null fk user | |

States: pending → accepted, or pending → expired, or pending → revoked (row deleted).

### password_reset_links

| Column | Type | Notes |
|---|---|---|
| id | text pk | |
| user_id | text fk user, cascade | |
| token_hash | text unique | |
| expires_at | timestamptz | 24 hours |
| used_at | timestamptz null | single use |

### boards

| Column | Type | Notes |
|---|---|---|
| id | text pk | |
| project_id | text fk projects, cascade | |
| name | text | 1 to 200 characters |
| position | integer | order in the board list |
| created_at | timestamptz | |

### characters

| Column | Type | Notes |
|---|---|---|
| id | text pk | |
| project_id | text fk projects, cascade | |
| board_id | text fk boards, set null | board that holds the character's frame |
| name | text | 1 to 100 characters, stored as typed |
| name_key | text | upper-cased, trimmed, inner spaces collapsed |
| created_at | timestamptz | |

Unique `(project_id, name_key)` (FR-037).

### files

| Column | Type | Notes |
|---|---|---|
| id | text pk | |
| project_id | text fk projects, cascade | |
| name | text | original file name |
| mime | text | detected from content, not trusted from the client |
| size | bigint | |
| storage_key | text | path under `DATA_DIR/files` |
| uploaded_by | text fk user | |
| created_at | timestamptz | |

### ydocs

| Column | Type | Notes |
|---|---|---|
| name | text pk | `script.<projectId>` or `board.<boardId>` |
| project_id | text fk projects, cascade | |
| data | bytea | full Yjs state |
| updated_at | timestamptz | |

### reader_settings

One row, `id = 1`: the instance's connection to a model for the Reader (spec 003).

| Column | Type | Notes |
|---|---|---|
| kind | text null | `openrouter`, `openai_compatible`, or `scripted` (tests only). Null when nothing is connected. |
| base_url | text null | `openai_compatible` only |
| model | text null | the model id |
| api_key_encrypted | text null | AES-256-GCM, key derived from the instance secret. Never returned. |
| key_last4 | text null | the only part of the key ever shown |
| transcription_model | text null | when set, audio can be transcribed |
| monthly_token_limit | bigint null | input plus output tokens per calendar month (UTC) |
| last_test_at, last_test_ok, last_test_message | | result of the last connection test |

### reader_usage

| Column | Type | Notes |
|---|---|---|
| id | text pk | |
| project_id | text null fk projects, set null | null for a connection test; kept after the project is deleted so the month still counts |
| user_id | text null fk user, set null | |
| feature | text | `test`, `ask`, `notes`, `suggest`, `interview`, `coverage`, `describe`, `transcribe` |
| model | text | |
| input_tokens, output_tokens | integer | as reported by the provider |
| created_at | timestamptz | indexed |

## Yjs documents

### Script document, `script.<projectId>`

- `content`: `Y.XmlFragment`, the ProseMirror document. Schema `doc: block+`, where block is one
  of `sceneHeading`, `action`, `character`, `dialogue`, `parenthetical`, `transition`, `shot`.
  Marks: `bold`, `italic`, `underline`.
- `titlePage`: `Y.Map<string>` with keys `title`, `credit`, `authors`, `source`, `draftDate`,
  `contact`.
- `readerNotes`: `Y.Map<Y.Map>` keyed by note id, written by the server (spec 003). Each note map
  has `id`, `kind` (`continuity`, `character`, `setup_payoff`, `clarity`), `text`, `quote` (the
  line's text when the note was made), `anchor` (a Yjs relative position as JSON, at the start of
  the element in `content`), `lineHash` (hash of the line's text), `status` (`open`, `resolved`,
  `dismissed`; clients change it), `askedBy` (`{ id, name }`), and `createdAt` (ISO time). A note
  whose element was deleted is detached; that is computed, not stored.

Scenes are derived: a scene runs from one `sceneHeading` to the next.

### Board document, `board.<boardId>`

- `items`: `Y.Map<Y.Map>` keyed by item id. Each item map has:

| Key | Type | Used by |
|---|---|---|
| id | string | all |
| type | `text`, `image`, `audio`, `drawing`, `link`, `attachment`, `character`, `arrow` | all |
| x, y, w, h | number | all (board coordinates) |
| order | number | all (position in document view; fractional values allowed for reordering) |
| characterId | string or null | all except `character` frames: the character the item belongs to |
| text | `Y.Text` | `text` |
| fileId, fileName, mime | string | `image`, `audio`, `attachment` |
| url, title | string | `link` |
| points | array of `[x, y, pressure]` relative to the item origin | `drawing` |
| color | string | `drawing`, `arrow`: a revision colour name, one of `Ink`, `Blue`, `Pink`, `Yellow`, `Green`, `Goldenrod`, `Salmon`, `Cherry`. Boards from before the revision colours hold hex values (`#1d1b18`, `#8c3b2b`, `#2f5f8a`, `#4d7a3a`, `#c08a1e`); clients show each as the nearest revision colour (Ink, Cherry, Blue, Green, Goldenrod) and anything else as Ink. |
| tag | string | `text`: the note's tag colour, a revision colour name as for `color`. Absent until someone chooses one; a note without it is tagged Ink. |
| peaks | array of numbers from 0 to 1 | `audio`: the waveform, computed in the browser the first time the file is decoded and saved so other people do not have to decode it. Absent until then. |
| duration | number (seconds) | `audio`: saved with `peaks` |
| characterRef | string | `character` frames: the character row id |
| description | string | `image`: a description, written by the Reader or the writer (spec 003) |
| describedBy | `reader` or `writer` | `image`: who wrote the description last |
| source | `transcript`, `interview`, or `coverage` | `text`: set when the Reader made the note |
| sourceItemId | string | `text` with `source: transcript`: the audio item it came from |
| from, to | `{ itemId: string or null, x: number, y: number }` | `arrow`: each end. With `itemId` set the end is attached to that item and `x`, `y` are the last known board position, used if the item is gone. With `itemId` null the end is free at board position `x`, `y`. The arrowhead is at `to`. |

An item belongs to a character when it is dropped or moved so that its centre lies inside that
character's frame; the client then writes `characterId`. Moving it out clears it.

### Awareness (both document kinds)

`{ user: { id, name, color } }` plus the editor's own cursor fields.

## Roles and permissions

| Action | viewer | editor | owner |
|---|---|---|---|
| Read script, boards, files, characters, members | yes | yes | yes |
| Export script (PDF, Fountain) | yes | yes | yes |
| Edit script and boards, upload files, manage boards and characters, import Fountain | no | yes | yes |
| Rename project, change format | no | yes | yes |
| Invite, change roles, remove members | no | no | yes |
| Download project archive, delete project | no | no | yes |

A user who is not a member gets "not found" for anything about the project (FR-020, User Story 3
scenario 3). Instance admins have no automatic access to project content.
