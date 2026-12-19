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

## Yjs documents

### Script document, `script.<projectId>`

- `content`: `Y.XmlFragment`, the ProseMirror document. Schema `doc: block+`, where block is one
  of `sceneHeading`, `action`, `character`, `dialogue`, `parenthetical`, `transition`, `shot`.
  Marks: `bold`, `italic`, `underline`.
- `titlePage`: `Y.Map<string>` with keys `title`, `credit`, `authors`, `source`, `draftDate`,
  `contact`.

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
