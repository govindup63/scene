# Scene

Scene is an open-source script writing app that you run on your own machine. It is for
screenwriters, playwrights, and audio drama writers, alone or in a small group, who want a proper
script editor, a freeform board for references and character work beside it, and the option to
write together, without handing their work to a hosted service. One instance holds many
accounts. Each project has members with roles, and the server checks those roles on every read
and write.

## What exists today, and what does not

Scene is early. Everything below is built and covered by automated tests: 90 server tests, 701
web client tests, 119 in the script package, and 31 in the shared package, all passing on the last
run. A Playwright suite (`apps/web/e2e/`) walks every user story in a real Chromium, with
separate browser contexts for separate people: writing, invite-only sign-up and admin reset
links, viewers and non-members, two writers typing at once with one going offline, the Desk,
characters, and import and export. It also measures typing in a 120-page script and panning a
board of 300 items, and holds the interface to the contrast and window-size rules in
[`DESIGN.md`](DESIGN.md). What none of this covers is the Docker install: see the note under "Run your
own Scene".

- **The Page**: a script editor for four formats (film, television, stage play, audio drama).
  Scene headings, action, character cues, dialogue, parentheticals, and transitions are
  formatted as you type. Tab and Enter move between element types. It offers character and
  location completion, a scene list you can jump through, an estimated page count, and a title
  page. Work saves on its own.
- **The Desk**: freeform boards next to the script. Click anywhere and type. Drop in images,
  audio, files, and links, or draw. The same items can be shown as a document, in an order you
  choose.
- **Characters**: a character is a frame on a board. Notes and images inside the frame belong to
  that character, and character names feed the Page's completion. A margin beside the Page shows
  the characters who speak in the current scene, with their notes and images. Ctrl-click (⌘-click
  on a Mac) a character's cue in the script, or put the cursor in it and press Ctrl+Enter
  (⌘+Enter), to go to their frame on the Desk. Renaming a character offers to update their cues
  in the script.
- **Sharing**: owners invite people as editors or viewers with an invitation link. Viewers get a
  read-only script. Someone who is not a member gets "not found" for every project address. The
  first account on an instance is the admin, and the admin chooses whether anyone can sign up or
  only people with an invitation. There is no email delivery: invitations are links you pass on
  yourself, and the admin issues password reset links.
- **Live editing**: several people can type in the same script at once and see each other's
  cursors. Edits made offline merge when the connection comes back.
- **Import and export**: import a Fountain file, export Fountain or PDF (Courier 12 pt, title
  page, page numbers), and, as owner, download an archive with the script, the boards, and every
  uploaded file.
- **The interface**: one 48 px bar on every screen, light and dark themes (or follow the
  system), and dark paper for the script in the dark theme unless you choose a white page. The
  current scene and the open board are marked with a highlighter-yellow edge. How it looks and
  why is written down in [`DESIGN.md`](DESIGN.md).
- **Keyboard**: press `?` anywhere outside a text field for every shortcut. On the Page, Ctrl+1
  to Ctrl+7 (⌘ on a Mac) pick the element, Tab and Shift+Tab move through them, Ctrl+Shift+F
  turns on focus mode (Escape leaves it), Ctrl+Alt+T opens the title page, and Ctrl+\ opens the
  character margin. On the Desk, V, T, D, A, C, and U pick Select, Text, Draw, Arrow, Character,
  and Upload, and Escape goes back to Select. Every control can be reached with Tab and shows a
  focus outline. On a board, Enter selects the focused item and the arrow keys move it;
  resizing, drawing, and drawing arrows still need a pointer.

Not in Scene yet: AI features of any kind, comments, a beat board, named drafts, sign-in through
an outside identity provider, and storage on S3 or any other object store (uploads go to local
disk). Phones and tablets can read a script but are not a writing target.

## Run your own Scene

You need Docker with the Compose plugin. Nothing else: no accounts, no keys, no files to edit.

```bash
git clone <this repository> scene
cd scene
docker compose up -d
```

Then open http://localhost:3000 and sign up. The first account becomes the instance admin.

This path has been run once, on macOS with Colima: the image built, the stack came up on Postgres
17, and an account, a project, and an uploaded file all survived `docker compose restart` and a
full `docker compose down` followed by `up -d`. The backup, restore, and upgrade steps below have
not been run yet. If something breaks for you, please open an issue with the output of
`docker compose logs app`.

### What `docker compose up -d` starts

Two containers:

- `app`: Scene itself, on port 3000. It serves the API under `/api`, live editing over a
  WebSocket at `/collab`, and the web client for every other address. It runs as a non-root user
  and checks its own health at `/api/instance`. Database migrations run on every start, so a new
  version brings its own schema changes.
- `db`: Postgres 17. It has no published port. Only `app` can reach it, over the compose network,
  so its default password (`scene`) never leaves the machine. To use a different one, set
  `POSTGRES_PASSWORD` before the first start; changing it later means changing it inside Postgres
  too.

### Using another address or port

Sign-in and sign-up check that the request comes from `PUBLIC_URL`. If you open Scene at any
other address, for example `http://192.168.1.20:3000` while `PUBLIC_URL` is still
`http://localhost:3000`, sign-up fails with `{"message":"Invalid origin","code":"INVALID_ORIGIN"}`.
Set it to the address people will type:

```bash
PUBLIC_URL=http://192.168.1.20:3000 docker compose up -d
```

To use another port, set `PORT`. `PUBLIC_URL` follows it unless you set that too:

```bash
PORT=8080 docker compose up -d
```

You can also put these values in a `.env` file next to `docker-compose.yml`; Compose reads it on
its own. If you put Scene behind a reverse proxy for HTTPS, set `PUBLIC_URL` to the `https://`
address and make sure the proxy passes WebSocket upgrades through for `/collab`. Also set
`TRUST_PROXY=true`, so that sign-in rate limits count per visitor (from `X-Forwarded-For`) rather
than lumping everyone in with the proxy's address. Leave it unset when people reach Scene
directly: then anyone could write that header and pick their own address.

### Where your data lives

In two named Docker volumes:

| Volume       | Mounted at                 | Holds                                            |
| ------------ | -------------------------- | ------------------------------------------------ |
| `scene_db`   | `/var/lib/postgresql/data` | Accounts, projects, members, scripts, and boards |
| `scene_data` | `/data` in `app`           | Uploaded files and the generated `auth-secret`   |

`docker compose down` keeps both volumes. `docker compose down -v` deletes them and everything in
them.

The `auth-secret` file signs everyone's sessions. If it is lost, every session ends and people
have to sign in again; nothing else is lost.

### Back up and restore

The simplest backup that is safe for Postgres copies both volumes while Scene is stopped. This
writes two archives into the current folder:

```bash
docker compose stop
docker run --rm -v scene_db:/volume -v "$PWD":/backup busybox \
  tar czf /backup/scene-db.tar.gz -C /volume .
docker run --rm -v scene_data:/volume -v "$PWD":/backup busybox \
  tar czf /backup/scene-data.tar.gz -C /volume .
docker compose start
```

To restore, on the same machine or a new one with this repository checked out:

```bash
docker compose down
docker volume create scene_db
docker volume create scene_data
docker run --rm -v scene_db:/volume -v "$PWD":/backup busybox \
  sh -c "find /volume -mindepth 1 -delete && tar xzf /backup/scene-db.tar.gz -C /volume"
docker run --rm -v scene_data:/volume -v "$PWD":/backup busybox \
  sh -c "find /volume -mindepth 1 -delete && tar xzf /backup/scene-data.tar.gz -C /volume"
docker compose up -d
```

If you would rather not stop Scene, `docker compose exec -T db pg_dump -U scene -Fc scene >
scene.dump` takes a consistent database dump while it runs. You still need a copy of the
`scene_data` volume for uploads.

### Upgrade

```bash
docker compose stop
# take a backup first, as above
git pull
docker compose up -d --build
```

The new image applies any new database migrations when it starts. Watch it come up with
`docker compose logs -f app`; a healthy start prints `Scene is listening on port 3000`.

Moving to a new major version of Postgres (18 and later) is not automatic. Postgres cannot read a
data volume from another major version, so that needs a `pg_dump` and restore.

## Configuration

Every value is optional. These are all the variables the server reads (from
`apps/server/src/config.ts`); an empty value counts as not set.

| Variable       | Default                                                 | Meaning                                                                                                                                                                                                                                                             |
| -------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`         | `3000`                                                  | Port the server listens on.                                                                                                                                                                                                                                         |
| `PUBLIC_URL`   | `http://localhost:<PORT>`                               | Address people use to reach Scene. Used in invitation and reset links, and sign-in requests must come from this origin. A trailing slash is removed.                                                                                                                |
| `DATABASE_URL` | empty                                                   | Postgres connection address. When empty, Scene runs an embedded database (PGlite) under `DATA_DIR/pg`, which is meant for development.                                                                                                                              |
| `DATA_DIR`     | `./data`, resolved from the folder the server starts in | Where uploaded files (`files/`), the embedded database (`pg/`), and the generated `auth-secret` are kept.                                                                                                                                                           |
| `AUTH_SECRET`  | generated                                               | Secret that signs sessions. When empty, Scene generates one on first start and saves it to `DATA_DIR/auth-secret`, then reuses it.                                                                                                                                  |
| `TRUST_PROXY`  | `false`                                                 | `true` or `false`. When `true`, the client address for sign-in rate limits is the left-most `X-Forwarded-For` entry. When `false`, it is the address of the connection, and `X-Forwarded-For` is ignored. Set it only behind a reverse proxy that sets that header. |

`docker-compose.yml` sets some of these for you and adds one of its own:

| Variable            | Compose default                                      | Meaning                                                                                       |
| ------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `DATABASE_URL`      | `postgres://scene:<POSTGRES_PASSWORD>@db:5432/scene` | Points at the `db` container.                                                                 |
| `DATA_DIR`          | `/data`, fixed                                       | The `scene_data` volume. Not read from your environment, because the volume is mounted there. |
| `POSTGRES_PASSWORD` | `scene`                                              | Password for the `scene` database user. Only used by Compose.                                 |

`.env.example` lists the server's variables with the same defaults.

## Develop

You need Node 26 and Bun 1.4. Bun installs packages and runs the scripts; Node runs the server.

```bash
bun install
bun run dev
```

`bun run dev` starts the server on port 3000 and the web client on port 5173. Open
http://localhost:5173; the client passes `/api` and `/collab` through to the server. In
development the server uses the embedded database, so there is no Postgres to install. Its data
goes to `apps/server/data/`, because the server runs from `apps/server`. Delete that folder to
start over.

Checks:

```bash
bun run check   # Biome lint and format check, then TypeScript in every workspace
bun run test    # Vitest in every workspace
bun run e2e     # Playwright; builds the client and starts its own server
```

Tests use an in-memory database, so they need no setup either. The end-to-end suite builds the
web client and runs the server on port 4318 with a fresh temporary `DATA_DIR` for each run, so it
never touches a dev server on 3000 or 5173. It needs Chromium once: `bunx playwright install
chromium` from `apps/web`. The two performance tests print what they measured as lines starting
with `[perf]`. To run one workspace, filter by
its name, for example `bun run --filter @scene/server test`.

To run the production build without Docker:

```bash
bun run --filter @scene/web build
PORT=3218 DATA_DIR=/tmp/scene-data PUBLIC_URL=http://localhost:3218 \
  bun run --filter @scene/server start
```

When `apps/web/dist` exists, the server serves it. Files under `/assets/` have content hashes in
their names and are sent with `Cache-Control: public, max-age=31536000, immutable`; everything
else, `index.html` included, with `Cache-Control: no-cache`, so a new version reaches browsers on
the next load.

## Repository layout

```text
.
├── apps/
│   ├── server/          Hono API, Hocuspocus live editing at /collab, Drizzle schema and migrations
│   └── web/             Vite and React client: the Page, the Desk, projects, admin
├── packages/
│   ├── script/          Fountain parser and writer, format profiles, page layout, PDF export
│   └── shared/          Roles and permissions, request and response schemas shared by server and web
├── specs/
│   ├── 001-writing-workspace/   Spec, plan, research, data model, API contracts, tasks for version one
│   └── 002-ui-refinement/       Tasks and briefs for the interface redesign
├── .specify/            Spec Kit: the constitution, templates, and scripts
├── .claude/
│   └── skills/          Spec Kit commands (speckit-specify, speckit-plan, and the rest)
├── AGENT_RULES.md       Rules for anyone writing code here
├── DESIGN.md            How the interface looks and behaves, and why
├── Dockerfile           Image for the server and the built web client
├── docker-compose.yml   Scene plus Postgres 17, for self-hosting
└── .env.example         Every environment variable, with defaults
```

## How the project is specified

Scene is built with [Spec Kit](https://github.com/github/spec-kit). Work starts as a written
spec, which becomes a plan and then a task list, and the code follows the tasks.

- The constitution, `.specify/memory/constitution.md`, holds the principles every change is
  checked against. Self-hosting with one command and multi-user access checks from the start are
  two of them.
- `specs/001-writing-workspace/` is version one: `spec.md` (user stories and requirements),
  `plan.md` and `research.md` (technical decisions and why), `data-model.md`, `contracts/` (the
  HTTP API, the real-time protocol, and the script package), `quickstart.md` (how to check each
  user story by hand), and `tasks.md`.
- `AGENT_RULES.md` holds the working rules: tests first, plain writing, no secrets in code.

## Licence

Scene is free software under the GNU Affero General Public License, version 3 (AGPL-3.0). The
full text is in [`LICENSE`](LICENSE).

In practice: you can use Scene, change it, and run your own instance for anyone you like. If you
run a changed version as a service that other people use over a network, you have to offer those
people the source of your changes under the same licence.

Copyright (C) 2026 Govind Pandey.
