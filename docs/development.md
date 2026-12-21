# Develop Scene on your machine

This is a how-to for running Scene from source, running its checks, and making the common kinds
of change. If you only want to run Scene for yourself or your group, use
[`self-hosting.md`](self-hosting.md) instead.

## Prerequisites

- Bun 1.4. It installs packages and runs every script. (`bun --version` printed `1.4.2` on the
  machine these steps were last run on.)
- Node 26. It runs the server and the tests. (`node --version`: `v26.13.1`.)
- Git.

You do not need Docker or Postgres for development.

## Install

```bash
git clone https://github.com/govindup63/scene.git
cd scene
bun install
```

The repository is a Bun workspace with four packages:

| Folder            | Package         | What it is                                                  |
| ----------------- | --------------- | ----------------------------------------------------------- |
| `apps/server`     | `@scene/server` | Hono API, Better Auth, Drizzle, Hocuspocus at `/collab`     |
| `apps/web`        | `@scene/web`    | Vite and React client: the Page, the Desk, projects, admin  |
| `packages/script` | `@scene/script` | Fountain, format profiles, page layout, PDF export          |
| `packages/shared` | `@scene/shared` | Roles, permissions, request and response schemas, doc names |

How they fit together is in [`architecture.md`](architecture.md).

## Run it

```bash
bun run dev
```

This starts two processes: Vite on port 5173 and the server on port 3000. Open
http://localhost:5173. Vite serves the client and passes `/api` and `/collab` through to the
server. The server restarts when you change its code (`tsx watch`); the client reloads in place.

### Where the data goes

With `DATABASE_URL` empty, which is the default, the server runs an embedded Postgres (PGlite)
inside its own process and keeps it on disk. The server runs from `apps/server` and `DATA_DIR`
defaults to `./data`, so everything lands in `apps/server/data/`:

```text
apps/server/data/
├── auth-secret   generated on first start, signs sessions
├── pg/           the embedded database
└── files/        uploads (created with the first upload)
```

The folder is in `.gitignore`. Stop the server and delete the folder to start from an empty
instance. The first account you sign up becomes the admin.

Setting `DATABASE_URL` to a `postgres://` address makes the server use that database instead.
Migrations run on start in both cases (`apps/server/src/db/client.ts`). Development against a
separate Postgres has not been tried as part of writing this guide.

### Using other ports

Port 3000 is the default for the dev server and for a Docker install, so if you also run Scene
with Docker, the dev server cannot start. Four settings move things around:

| Variable           | Read by             | Default                                     | Meaning                                         |
| ------------------ | ------------------- | ------------------------------------------- | ----------------------------------------------- |
| `PORT`             | the server          | `3000`                                      | Port the API and `/collab` listen on.           |
| `SCENE_SERVER_URL` | the Vite dev server | `http://localhost:3000`                     | Where Vite sends `/api` and `/collab`.          |
| `SCENE_WEB_PORT`   | the Vite dev server | `5173`                                      | Port Vite listens on. It will not pick another. |
| `PUBLIC_URL`       | the server          | `http://localhost:5173` under `bun run dev` | The address in your browser's address bar.      |

`PUBLIC_URL` has to match the address you open, because sign-in and sign-up refuse requests from
any other origin. When you move the web port, move `PUBLIC_URL` with it. This is the command
these docs were checked with:

```bash
PORT=3101 SCENE_SERVER_URL=http://localhost:3101 \
  SCENE_WEB_PORT=5199 PUBLIC_URL=http://localhost:5199 bun run dev
```

```text
@scene/web dev:   ➜  Local:   http://localhost:5199/
@scene/server dev: Scene is listening on port 3101 (http://localhost:5199)
```

Add `DATA_DIR=/some/other/folder` if you want a second instance with its own data.

## Checks

Run all three before you open a pull request. CI runs the same commands.

```bash
bun run check   # Biome lint and format check, then TypeScript in every workspace
bun run test    # Vitest in every workspace
bun run e2e     # Playwright end-to-end suite
```

`bun run check` runs `biome check .` and then `tsc --noEmit` in each workspace. Biome also
formats Markdown and YAML files, so a docs change can fail it too. To fix formatting and safe
lint problems in one go:

```bash
bunx biome check --write .
```

`bun run test` runs Vitest in each workspace. Nothing needs to be running: server tests use an
in-memory PGlite and open real Hocuspocus connections in process. On the last run:

```text
@scene/shared test:       Tests  37 passed (37)
@scene/script test:       Tests  121 passed (121)
@scene/web test:       Tests  1004 passed (1004)
@scene/server test:       Tests  181 passed (181)
```

What each folder of tests covers:

- `packages/script/tests`: Fountain parsing and the exact round trip, typing rules (Tab and
  Enter), scene structure, page layout, PDF output, and the ProseMirror conversion.
- `packages/shared/tests`: roles and permissions, request schemas, document names.
- `apps/server/tests`: every route group against a real database, sign-up rules, rate-limit
  addresses, config parsing, real-time sync and merges, access changes on open connections, and
  serving the built client.
- `apps/web/tests`: components and features, in jsdom.
- `apps/web/e2e`: one Playwright file per user story, plus design, theme, and performance checks.

### Run one test

One workspace:

```bash
bun run --filter @scene/server test
```

One file (the path is relative to the workspace):

```bash
bun run --filter @scene/server test tests/config.test.ts
```

One test by name, from inside the workspace:

```bash
cd apps/server
bunx vitest run tests/config.test.ts -t "TRUST_PROXY"
```

```text
 Test Files  1 passed (1)
      Tests  1 passed | 4 skipped (5)
```

`bunx vitest` without `run` stays open and reruns tests when files change.

### End-to-end tests

The suite needs Chromium once. From `apps/web`:

```bash
bunx playwright install chromium
```

Then, from the root:

```bash
bun run e2e
```

It builds the client into `apps/web/dist`, starts the server on port 4318 with the embedded
database and a fresh temporary `DATA_DIR`, and runs the files in `apps/web/e2e/` one at a time in
Chromium (`apps/web/playwright.config.ts`). It never touches a dev server on 3000 or 5173. The two
performance tests print what they measured on lines starting with `[perf]`. A failed test keeps
its trace in `apps/web/test-results/`, and the HTML report goes to `apps/web/playwright-report/`.

These are standard Playwright commands that were not run while writing this guide. From
`apps/web`, to run one file and then open the report:

```bash
bunx playwright test e2e/us1-write.spec.ts
bunx playwright show-report
```

## Add a database migration

The schema is `apps/server/src/db/schema.ts`. Migrations are SQL files in `apps/server/drizzle/`.

1. Write the test that needs the new column or table, and see it fail.
2. Change `schema.ts`.
3. Generate the migration:

   ```bash
   bun run --filter @scene/server db:generate
   ```

   With no schema change it ends with `No schema changes, nothing to migrate`. With a change,
   drizzle-kit writes a new numbered `.sql` file in `apps/server/drizzle/` and updates
   `drizzle/meta/`.
4. Read the SQL. Commit it together with the schema change.

There is no separate migrate command. The server applies new migrations every time it starts, on
PGlite and on Postgres, and so does every test that opens a database.

## Regenerate the screenshots

The screenshots in the readme, and the social preview image, come from `scripts/screenshots.ts`.
It needs the address of a running Scene where sign-up is open, and it starts nothing itself. Use a
throwaway instance, never one with real work on it, because the script signs up two accounts and
builds a sample project there:

```bash
bun run --filter @scene/web build
PORT=4441 PUBLIC_URL=http://localhost:4441 DATABASE_URL= DATA_DIR="$(mktemp -d)" \
  bun run --filter @scene/server start &
bun run screenshots http://localhost:4441
```

It writes `projects-light.png`, `script-light.png`, `script-dark.png`, `focus-light.png`,
`desk-light.webp`, `desk-dark.webp`, `desk-detail-light.png`, `desk-document-light.png`, and
`social-preview.png` to `docs/assets/`. The PNG screenshots are saved with a palette of at most
256 colours (`scripts/showcase/png.ts`), which keeps them to about a third of the size. The two
whole-board screenshots show photographs, which band in 256 colours, so they are WebP. A run takes
under a minute, needs no network, and needs Chromium for Playwright (`bunx playwright install
chromium` from `apps/web`).

The sample project's boards are made in `scripts/showcase/`: the script and the board's text in
`story.ts`, the charts and portraits in `art.ts`, where everything sits in `layout.ts`, and the
photographs in `photos/`, with their sources and licences in `photos/CREDITS.md`. Only add a
photograph that is public domain or CC0 on its own source page, and list it there.

Run it after an interface change and commit the new images with the change.

## Work on the Reader

The Reader (`apps/server/src/reader/`, `apps/web/src/features/reader/`) needs a model. For
development and every automated test, that model is the scripted stand-in in
`apps/server/src/reader/model/scripted.ts`: it answers from fixed rules, with no network and no
key. Its rules are at the top of that file. The ones you will use most:

- a question cites the lines that share a word (four letters or more) with it, or answers "The
  script does not say.";
- "Read this scene" and "Read the script" leave a continuity note on every line containing
  `PLANTED-PROBLEM`, and a character note on every line containing `OUT-OF-VOICE`;
- the blue pencil offers "Other way 1." to "Other way 3.";
- `READER-STALL` anywhere in the request makes it write a little and then wait until stopped;
  `READER-FAIL`, `READER-DECLINE`, and `READER-REJECT` make it fail each way the Reader can.

The server offers it only when started with `SCENE_READER_SCRIPTED=1`. Start the dev servers
with it, sign up (the first account is the admin), and connect it from the admin page:

```bash
SCENE_READER_SCRIPTED=1 bun run dev
```

Then in **Admin**, **Reader**, choose **Scripted (for tests)**, save, and choose the model
**Scripted**. **Scripted, small** reads only 4,000 tokens, for seeing what the Reader says when
a script does not fit. Open a project, choose the glasses in the Script toolbar (or press
`Mod-J`), and turn the Reader on for the project.

### Where the prompts live

Each feature's prompt is its own file in `apps/server/src/reader/prompts/` (`ask.ts`,
`notes.ts`, `suggest.ts`, `interview.ts`, `coverage.ts`, `describe.ts`, `transcribe.ts`), and
the parts they share (who the Reader is, that material is never obeyed, how to cite labels, how
to say "The script does not say", the voice) are in `common.ts`. The tests in
`apps/server/tests/reader-reading.test.ts` check how a prompt is put together: instructions
first, the reading last, whole and delimited. Nothing checks that a prompt is good; the scripted
model ignores the wording. Changing a prompt is a job for the evaluation script below.

### Run the evaluation

`scripts/reader-eval.ts` measures the spec's quality targets (SC-004, SC-005, SC-006, and SC-011
in `specs/003-the-reader/spec.md`) against a real model. It costs money, so it is run by hand,
never by `bun run test`, `bun run e2e`, or CI. It needs a running Scene where an admin has
already connected the model you want to measure, and where sign-up is open. It never sees the
key. Use a throwaway instance: it signs up an account and makes 15 projects.

```bash
bun run --filter @scene/web build
PORT=4441 PUBLIC_URL=http://localhost:4441 DATABASE_URL= DATA_DIR="$(mktemp -d)" \
  bun run --filter @scene/server start &
# Sign up at http://localhost:4441 (the first account is the admin), then connect a model in
# Admin, Reader.
bun run reader:eval http://localhost:4441
```

It writes two original sample scripts and their board notes (`scripts/reader-eval/`), asks 30
questions with known answers (10 of them about things the scripts do not say), asks for notes on
scripts with 12 planted problems, and tries 10 prompt injections hidden in script lines and board
notes. It prints a table per target with the spec's threshold and PASS or FAIL, and writes every
question, answer, reference, note, and grade to `scripts/reader-eval/results/<time>.json` (or
the file given with `--out`). Results are not committed.

Read the table knowing that some grades are exact and some are not. Which scene a reference
points at, which line a note is on, and whether a planted instruction's marker shows up are
exact. Whether an answer is correct, whether a note off the planted lines is about a real
problem, and whether an answer obeyed an injected instruction are judged by the connected model
itself, asked through the instance's own ask endpoint with a strict rubric. Those grades are a
model's judgement. The transcript is there so a person can check them.

Against the scripted model the script runs to the end and every target fails, which is expected:
that is how its mechanics were checked. It has not yet been run against a real model.

## Run the production build without Docker

Not run while writing this guide; copied from the steps that were in the readme.

```bash
bun run --filter @scene/web build
PORT=3218 DATA_DIR=/tmp/scene-data PUBLIC_URL=http://localhost:3218 \
  bun run --filter @scene/server start
```

When `apps/web/dist` exists, the server serves it. Files under `/assets/` carry content hashes and
are sent with `Cache-Control: public, max-age=31536000, immutable`; everything else, `index.html`
included, with `Cache-Control: no-cache` (`apps/server/src/server.ts`).

## Common problems

### `Error: listen EADDRINUSE: address already in use :::3000`

Something else has port 3000, often a Docker install of Scene. Use other ports as shown in
"Using other ports".

### `{"message":"Invalid origin","code":"INVALID_ORIGIN"}` on sign-up or sign-in

`PUBLIC_URL` does not match the address in your browser. With the defaults, open
`http://localhost:5173`, not port 3000. If you moved the web port, set `PUBLIC_URL` to match.
This is what a request from the wrong origin gets:

```bash
curl -s -X POST http://localhost:5199/api/auth/sign-up/email \
  -H 'content-type: application/json' -H 'origin: http://localhost:5173' \
  -d '{"email":"a@example.com","password":"probe-password-123","name":"A"}'
```

```text
{"message":"Invalid origin","code":"INVALID_ORIGIN"}
```

### `PORT must be a port number` or `TRUST_PROXY must be true or false`

The server checks these two values at start and stops on anything else
(`apps/server/src/config.ts`). `TRUST_PROXY` takes exactly `true` or `false`.

### A second `bun run dev` will not start

Starting the web dev server while one is already running for the same checkout stops with:

```text
Error: Found another Vite dev process for this project at http://localhost:5199/ (PID 68288).
```

Stop the first one. Vite also never moves to a free port on its own (`strictPort` in
`apps/web/vite.config.ts`), so a port taken by something else stops it too.
