# Run your own Scene

This is a how-to for running Scene for yourself or a group with Docker Compose: installing it,
the first account, configuration, HTTPS behind a reverse proxy, backups, and upgrades. The
variables are listed in a reference table near the end.

What has been run and what has not, so you know how much to trust each part:

- The install and a restart have been run, on macOS with Colima. The image built, the stack came
  up on Postgres 17, and an account, a project, and an uploaded file all survived
  `docker compose restart` and a full `docker compose down` followed by `up -d`.
- The reverse proxy, backup, restore, and upgrade steps have not been run yet.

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

The `auth-secret` file signs everyone's sessions. If it is lost, every session ends and people
have to sign in again; nothing else is lost.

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

| Variable       | Default                                                 | Meaning                                                                                                                                                                                             |
| -------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`         | `3000`                                                  | Port the server listens on. Must be a whole number from 0 to 65535, or the server stops at start.                                                                                                   |
| `PUBLIC_URL`   | `http://localhost:<PORT>`                               | Address people use to reach Scene. Used in invitation and reset links; sign-in requests must come from this origin. A trailing slash is removed.                                                    |
| `DATABASE_URL` | empty                                                   | Postgres connection address. When empty, Scene runs an embedded database (PGlite) under `DATA_DIR/pg`, which is meant for development.                                                              |
| `DATA_DIR`     | `./data`, resolved from the folder the server starts in | Where uploaded files (`files/`), the embedded database (`pg/`), and the generated `auth-secret` are kept.                                                                                           |
| `AUTH_SECRET`  | generated                                               | Secret that signs sessions. When empty, Scene generates one on first start, saves it to `DATA_DIR/auth-secret`, and reuses it.                                                                      |
| `TRUST_PROXY`  | `false`                                                 | `true` or `false`; anything else stops the server at start. When `true`, the client address for sign-in rate limits is the left-most `X-Forwarded-For` entry. When `false`, that header is ignored. |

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
