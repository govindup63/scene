# Run your own Scene

This is a how-to for running Scene for yourself or a group with Docker Compose: installing it,
the first account, connecting a model for the Reader, configuration, HTTPS behind a reverse
proxy, backups, and upgrades. The variables are listed in a reference table near the end.

What has been run and what has not, so you know how much to trust each part:

- The install and a restart have been run, on macOS with Colima. The image built, the stack came
  up on Postgres 17, and an account, a project, and an uploaded file all survived
  `docker compose restart` and a full `docker compose down` followed by `up -d`.
- The reverse proxy, backup, restore, and upgrade steps have not been run yet.
- Connecting a model for the Reader has been run only against Scene's scripted stand-in model,
  in development and in the end-to-end tests. Nothing in that section has been run against the
  real OpenRouter or against a model at your own address yet.

If something breaks, please open an issue with the output of `docker compose logs app`.

## Install

You need Docker with the Compose plugin. Nothing else: no accounts, no keys, no files to edit.

```bash
git clone https://github.com/govindup63/scene.git
cd scene
docker compose up -d
```

The first start builds the image from the `Dockerfile`. Then open http://localhost:3000.

Two containers start:

- `app`: Scene itself, on port 3000. It serves the API under `/api`, live editing over a
  WebSocket at `/collab`, and the web client for every other address. It runs as a non-root user
  and checks its own health at `/api/instance`. Database migrations run on every start.
- `db`: Postgres 17. It has no published port. Only `app` can reach it, over the Compose network,
  so its default password (`scene`) never leaves the machine. To use another one, set
  `POSTGRES_PASSWORD` before the first start. Changing it later means changing it inside Postgres
  too.

`docker compose logs -f app` shows the server. A healthy start prints a line like
`Scene is listening on port 3000 (http://localhost:3000)`.

## The first account

Sign up at http://localhost:3000. The first account on an instance becomes its admin.

The admin chooses whether anyone can sign up or only people with an invitation, and issues
password reset links: Scene sends no email, so invitations and reset links are links you pass on
yourself. The admin has no automatic access to anyone's projects.

## Use another address or port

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
its own:

```bash
PUBLIC_URL=https://scene.example.com
TRUST_PROXY=true
```

## Connect a model for the Reader

The Reader is Scene's script reader: writers can ask it about their script and boards, ask it to
read a scene and leave notes, and ask it for other ways to say a line. It is off until an admin
connects a model, and then off for each project until that project's owner turns it on. Scene
works the same without it.

Not run against a real provider yet. Everything below has been run against Scene's scripted
stand-in model only (see "SCENE_READER_SCRIPTED" in the reference). The steps follow the code in
`apps/server/src/reader/`, but nobody has yet saved a real OpenRouter key, picked a real model,
and asked a real question. If you are the first, please open an issue with what happened.

### Connect OpenRouter

[OpenRouter](https://openrouter.ai) is one key for models from many providers.

1. Make a key at https://openrouter.ai/keys. Give it a credit limit there if you want a hard cap
   on spending; Scene's own limit (below) counts tokens, not money.
2. Sign in to Scene as the admin, open the account menu, choose **Admin**, and go to the
   **Reader** section.
3. Choose **OpenRouter**, paste the key into **API key**, and choose **Save connection**. The
   field empties, and from then on shows only "Saved, ending" and the key's last four
   characters. The key is encrypted in the database and is never sent to a browser again.
4. Under **Model**, search the list (it comes from OpenRouter) and choose one, then save.
5. Choose **Test connection**. Scene sends one tiny request ("Are you there?"), with nothing from
   any project in it, and shows the result.

Every request to OpenRouter asks it to use only providers that do not store or train on prompts
(OpenRouter's `data_collection: "deny"` preference, set in
`apps/server/src/reader/model/openrouter.ts`). OpenRouter then passes the request to the
provider of the model you chose, so that provider sees the text too.

### Connect a model at your own address

Any server that speaks the OpenAI-compatible chat protocol works: Ollama, llama.cpp's server,
vLLM, LM Studio, and others.

1. In **Admin**, **Reader**, choose **A model at your own address**.
2. Enter the address of its API, the part before `/chat/completions`, for example
   `http://192.168.1.20:11434/v1` for Ollama. Scene runs in a container, so `localhost` there is
   the container itself: use the machine's address on your network instead.
3. Enter a key only if your server wants one, and save.
4. Choose a model from the list your server reports (`GET <address>/models`), save, and test.

Some servers do not report how much a model can read (Ollama does not). Scene then assumes
32,000 tokens and says, under each answer, which scenes it could not fit.

### Choose a model

- The Reader sends the whole script and the boards' text with every request. Pick a model that
  can read that much: a feature script is very roughly 30,000 to 50,000 tokens. The list shows
  "reads N tokens" for each model that reports it. When the material does not fit, the Reader
  keeps the scenes nearest the writer and says exactly what it left out.
- **Describe** for images needs a model that accepts images. When the provider's model list says
  the chosen model does not (OpenRouter's list says which models take images), Scene does not
  offer Describe or Describe all images, and the admin page says so beside the model. A server
  at your own address does not say what its models take, so Scene offers Describe there, and
  with a model that cannot read images, describing fails with one of the Reader's failure
  sentences. Which one depends on how the server answers; this has not been tried.
- The quality targets in `specs/003-the-reader/spec.md` (correct answers, notes that find real
  problems, ignoring instructions planted in the script) are meant to be met by a current Claude
  model through OpenRouter. They have not been measured yet; `bun run reader:eval` measures
  them (see `docs/development.md`). A smaller or local model may fall well short.

### The transcription model

Transcription is optional. Under **Transcription**, choose a model that accepts audio; the list
shows only those. It uses the same connection and key. When one is chosen, a selected audio card
on the Desk offers **Transcribe**; when none is, the action is not shown.

### The monthly limit

Under **Monthly limit (tokens)** you can set how many tokens the whole instance may use in a
calendar month (UTC), input and output together. The usage table beside it shows each month's
totals and number of requests. Once the month's total reaches the limit, the Reader refuses new
requests with "This instance has reached its limit for the month." An answer already being
written finishes. The rest of Scene is not affected. Usage rows are kept when a project is
deleted, so deleting a project does not give its tokens back.

If the server cannot write a usage row (the database is briefly unreachable, say), the writer
still gets their answer, and the server log gets a line starting
`Reader usage was not recorded` with the project, user, feature, model, and token counts. That
month's total is short by that much; the log line is how you find out.

### What is sent where, and when

Nothing leaves the server until an editor or owner asks for something in a project whose owner
turned the Reader on. Before turning it on, the owner sees one sentence naming where the text
will go. Turning it off stops any answer being written and sends nothing more.

| When a writer asks to...                                                            | What is sent                                                                                                                                                 | To                        |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------- |
| Ask a question, get notes, get coverage, interview a character, use the blue pencil | The script as it is now, the text of every board (notes, link titles, image descriptions, transcripts), character names, and the conversation or instruction | The connected model       |
| Describe an image                                                                   | That image's file                                                                                                                                            | The connected model       |
| Transcribe an audio card                                                            | That audio file                                                                                                                                              | The transcription model   |
| Test the connection (admin)                                                         | "Are you there?" and nothing else                                                                                                                            | The connected model       |
| Open the model list (admin)                                                         | Only the key                                                                                                                                                 | The provider's model list |

Conversations are kept in the writer's browser, not on the server. Notes are kept in the
project, descriptions and transcripts on its boards. Suggestions are not kept anywhere unless
the writer accepts one.

### The variables this added

The Reader is configured on the admin page, not with variables. It adds one variable, for tests
only, and gives one existing variable a second job:

- `SCENE_READER_SCRIPTED=1` lets an admin choose "Scripted (for tests)", a stand-in model that
  answers from fixed rules with no network. The end-to-end tests set it. Do not set it on an
  instance people use.
- `AUTH_SECRET` (or the generated `auth-secret` file) is also what the saved API key is
  encrypted with. If it changes, the saved key cannot be read. Scene then treats the Reader as
  not connected, so writers see it as off rather than failing, and the admin page's Reader
  section says "The saved key can no longer be read, because the instance secret (AUTH_SECRET)
  has changed. Enter the key again and save." Saving the key again connects it. This is covered
  by the server's tests; it has not been tried on a real instance.

## Put it behind a reverse proxy with HTTPS

Not run yet. Scene does not terminate TLS itself; put a reverse proxy in front of it for HTTPS.
The proxy has to:

- pass WebSocket upgrades through for `/collab`, or live editing will not connect;
- set `X-Forwarded-For` to the visitor's address.

With [Caddy](https://caddyserver.com/), which gets a certificate on its own and does both of the
above by default, a whole `Caddyfile` is:

```text
scene.example.com {
	reverse_proxy localhost:3000
}
```

Then set two values in `.env` and restart with `docker compose up -d`:

```bash
PUBLIC_URL=https://scene.example.com
TRUST_PROXY=true
```

### When to set `TRUST_PROXY`

Sign-in has rate limits that count attempts per client address. Behind a proxy, every request
comes from the proxy's address, so everyone would share one limit. `TRUST_PROXY=true` makes Scene
take the client address from the left-most `X-Forwarded-For` entry instead.

Only set it when every request goes through a proxy that sets that header. Without a proxy,
anyone can write `X-Forwarded-For` and pick their own address. Note that `docker-compose.yml`
publishes port 3000 on every network interface of the machine, so with a proxy in front you
should also block port 3000 from outside with your firewall. Otherwise people can still reach
Scene directly and get around the proxy.

## Where your data lives

In two named Docker volumes:

| Volume       | Mounted at                 | Holds                                            |
| ------------ | -------------------------- | ------------------------------------------------ |
| `scene_db`   | `/var/lib/postgresql/data` | Accounts, projects, members, scripts, and boards |
| `scene_data` | `/data` in `app`           | Uploaded files and the generated `auth-secret`   |

`docker compose down` keeps both volumes. `docker compose down -v` deletes them and everything in
them.

The `auth-secret` file signs everyone's sessions, and the Reader's saved API key is encrypted
with a key made from it. If it is lost, every session ends and people have to sign in again, and
an admin has to enter the Reader's API key again; nothing else is lost.

## Back up

Not run yet. The simplest backup that is safe for Postgres copies both volumes while Scene is
stopped. This writes two archives into the current folder:

```bash
docker compose stop
docker run --rm -v scene_db:/volume -v "$PWD":/backup busybox \
  tar czf /backup/scene-db.tar.gz -C /volume .
docker run --rm -v scene_data:/volume -v "$PWD":/backup busybox \
  tar czf /backup/scene-data.tar.gz -C /volume .
docker compose start
```

If you would rather not stop Scene, this takes a consistent database dump while it runs:

```bash
docker compose exec -T db pg_dump -U scene -Fc scene > scene.dump
```

You still need a copy of the `scene_data` volume for uploads.

## Restore

Not run yet. On the same machine, or a new one with this repository checked out, with the two
archives from "Back up" in the current folder:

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

## Upgrade

Not run yet. Take a backup first, then:

```bash
docker compose stop
git pull
docker compose up -d --build
```

The new image applies any new database migrations when it starts. Watch it come up with
`docker compose logs -f app`. Read [`CHANGELOG.md`](../CHANGELOG.md) before you upgrade: until
1.0, a release can need steps by hand, and they are written there.

Moving to a new major version of Postgres (18 and later) is not automatic. Postgres cannot read a
data volume from another major version, so that needs a `pg_dump` and a restore.

## Configuration reference

Every value is optional. An empty value counts as not set.

### Variables the server reads

From `apps/server/src/config.ts`. `.env.example` lists the same names with the same defaults.

| Variable                | Default                                                 | Meaning                                                                                                                                                                                                                     |
| ----------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                  | `3000`                                                  | Port the server listens on. Must be a whole number from 0 to 65535, or the server stops at start.                                                                                                                           |
| `PUBLIC_URL`            | `http://localhost:<PORT>`                               | Address people use to reach Scene. Used in invitation and reset links; sign-in requests must come from this origin. A trailing slash is removed.                                                                            |
| `DATABASE_URL`          | empty                                                   | Postgres connection address. When empty, Scene runs an embedded database (PGlite) under `DATA_DIR/pg`, which is meant for development.                                                                                      |
| `DATA_DIR`              | `./data`, resolved from the folder the server starts in | Where uploaded files (`files/`), the embedded database (`pg/`), and the generated `auth-secret` are kept.                                                                                                                   |
| `AUTH_SECRET`           | generated                                               | Secret that signs sessions and encrypts the Reader's saved key. When empty, Scene generates one on first start, saves it to `DATA_DIR/auth-secret`, and reuses it. If it changes, the Reader's key has to be entered again. |
| `TRUST_PROXY`           | `false`                                                 | `true` or `false`; anything else stops the server at start. When `true`, the client address for sign-in rate limits is the left-most `X-Forwarded-For` entry. When `false`, that header is ignored.                         |
| `SCENE_READER_SCRIPTED` | empty                                                   | `1` lets an admin connect the Reader to the scripted stand-in model. For automated tests only; any other value is off.                                                                                                      |

### What `docker-compose.yml` sets

| Variable            | Compose default                                      | Meaning                                                                                       |
| ------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `PORT`              | `3000`                                               | Passed to the server, and published on the same port on the host.                             |
| `PUBLIC_URL`        | `http://localhost:${PORT}`                           | Passed to the server.                                                                         |
| `DATABASE_URL`      | `postgres://scene:<POSTGRES_PASSWORD>@db:5432/scene` | Points at the `db` container.                                                                 |
| `DATA_DIR`          | `/data`, fixed                                       | The `scene_data` volume. Not read from your environment, because the volume is mounted there. |
| `AUTH_SECRET`       | empty, so generated                                  | Passed to the server.                                                                         |
| `TRUST_PROXY`       | `false`                                              | Passed to the server.                                                                         |
| `POSTGRES_PASSWORD` | `scene`                                              | Password for the `scene` database user. Only used by Compose.                                 |
