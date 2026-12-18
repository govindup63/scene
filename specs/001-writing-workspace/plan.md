# Implementation Plan: Scene Version One, the Writing Workspace

**Branch**: `001-writing-workspace` | **Date**: 2026-12-18 | **Spec**: [spec.md](./spec.md)

## Summary

Scene v1 is a self-hosted web app: a script editor (the Page) that several people edit at once, a
freeform board (the Desk), and characters that link the two. One Node server holds the HTTP API,
the real-time sync endpoint, and the built web client. Postgres is the system of record. Script
and board content are Yjs documents, which gives concurrent editing, offline work, and per-user
undo without custom merge code. Everything that is not concurrent free text (accounts, projects,
memberships, boards, characters, files) is ordinary relational data behind a role-checked API.

## Technical Context

**Language/Version**: TypeScript 5.x, strict. Node 26 at runtime. Bun 1.4 as package manager and
script runner only.

**Primary Dependencies**:
- Server: Hono, `@hono/node-server`, Better Auth (email and password, admin plugin), Drizzle ORM,
  `@hocuspocus/server`, Yjs, y-prosemirror, zod, archiver.
- Web: React 19, Vite, React Router, TanStack Query, Tiptap (ProseMirror) with the collaboration
  extensions, `@hocuspocus/provider`, y-indexeddb, `@xyflow/react`, perfect-freehand, Tailwind,
  Radix primitives.
- Shared: pdf-lib (in `@scene/script`), zod (in `@scene/shared`).

**Storage**: Postgres 17 in production. PGlite (Postgres compiled to WASM, in process) when
`DATABASE_URL` is not set, used for tests and for local development without Docker. Uploaded files
on local disk under `DATA_DIR/files`.

**Testing**: Vitest for unit and integration tests in every workspace. Server integration tests
call the Hono app in process against PGlite. Real-time tests connect real Hocuspocus providers
over WebSocket in Node. Playwright for end-to-end tests of each user story.

**Target Platform**: Linux container for the server. Current desktop Chrome, Firefox, Safari for
the client.

**Project Type**: Web application (one server, one browser client) in a monorepo.

**Performance Goals**: Keystroke to paint under 16 ms in a 120-page script. Remote edits visible
in under 1 s. A 300-item board pans at 60 fps.

**Constraints**: One `docker compose up -d` with no outside accounts. Works offline for editing
already-open documents. No secrets in the client bundle. No outbound network calls from the
server in v1.

**Scale/Scope**: Tens of users per instance, about 10 people in one document, scripts up to
about 200 pages, boards up to a few hundred items.

## Constitution Check

| Principle | Gate | Result |
|---|---|---|
| I. The Page Comes First | Page works with no board, no character, no AI | Pass. User Story 1 is built and testable before the Desk exists. |
| II. Writers Own Their Work | Fountain, PDF, and full archive export; no outbound calls | Pass. FR-042 to FR-045. Link cards do not fetch the linked page (see research.md R9). |
| III. AI Reads; Writes Only When Asked | No AI in v1; product complete without it | Pass. |
| IV. Self-Hostable by Default | One command, no third-party account, env-var config with defaults | Pass. Secrets are generated on first start when not supplied (R11). |
| V. Multi-User from the First Line | Every row scoped to a project; server-side role checks; concurrent editing | Pass. One `requireRole` gate for HTTP, one `onAuthenticate` gate for real-time. |
| VI. Tests First | Test tasks precede implementation tasks in tasks.md | Pass. |
| VII. Keep It Simple | Fewest moving parts that satisfy the spec | Pass with one recorded deviation below. |

Post-design re-check: no new violations. The design has two workspaces under `packages/` because
each has two real callers (server and web). The editor and the Desk stay inside `apps/web` because
they have one caller.

## Project Structure

### Documentation (this feature)

```text
specs/001-writing-workspace/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── http-api.md
│   ├── realtime.md
│   └── script-package.md
├── checklists/requirements.md
└── tasks.md
```

### Source Code (repository root)

```text
package.json                 # Bun workspaces: apps/*, packages/*
tsconfig.base.json
biome.json
docker-compose.yml
Dockerfile
.env.example
readme.md
apps/
├── server/
│   ├── src/
│   │   ├── index.ts         # starts HTTP + WebSocket, serves built web client
│   │   ├── app.ts           # Hono app factory (takes db, storage, settings)
│   │   ├── config.ts        # env parsing, first-start secret generation
│   │   ├── db/              # Drizzle schema, migrations, client (postgres or PGlite)
│   │   ├── auth/            # Better Auth setup, session middleware, requireRole
│   │   ├── routes/          # instance, admin, projects, members, invitations,
│   │   │                    # boards, characters, files, archive
│   │   ├── realtime/        # Hocuspocus server, auth, persistence, revocation
│   │   └── storage/         # local-disk file storage
│   └── tests/               # integration tests per route group + realtime
└── web/
    ├── src/
    │   ├── main.tsx, router.tsx
    │   ├── lib/             # api client, auth client, query keys, collab provider helper
    │   ├── components/      # shared UI primitives
    │   ├── features/
    │   │   ├── auth/        # sign in, sign up, reset with link
    │   │   ├── admin/       # instance settings, users
    │   │   ├── projects/    # list, create, settings, members, invitations
    │   │   ├── page/        # script editor: nodes, keymap, completion, scene list,
    │   │   │                # title page, status, import/export
    │   │   ├── desk/        # boards, items, drawing, document view, uploads
    │   │   └── characters/  # character frames, margin, script-to-desk navigation
    │   └── styles/
    ├── tests/               # component and unit tests
    └── e2e/                 # Playwright, one file per user story
packages/
├── script/                  # @scene/script: elements, Fountain, formats, layout, PDF
│   ├── src/
│   └── tests/
└── shared/                  # @scene/shared: roles, permissions, zod schemas, doc names,
    ├── src/                 # board item types, realtime message types
    └── tests/
```

**Structure Decision**: Web application in a monorepo. `apps/server` and `apps/web` are the two
deployables' sources (shipped as one container). `packages/script` holds everything about the
script format and is pure TypeScript with no DOM or Node dependency, so the server (archive
export) and the client (editor, import, export) share it. `packages/shared` holds the types and
rules both sides must agree on.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Constitution's Technology Constraints mention S3-compatible storage as an option; v1 ships local disk only | The spec does not require it, and a second driver cannot be tested without extra infrastructure | Shipping an untested S3 driver would break Principle VI. Storage sits behind three functions (`put`, `get`, `remove`), so adding the driver later touches one folder. |
| Two database drivers (Postgres and PGlite) | The development machine has no running Docker daemon or Postgres; tests must run anywhere with no setup | Requiring a database server for every test run slows the test-first loop. Drizzle hides the difference; the same migrations run on both. |
