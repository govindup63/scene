# Quickstart: checking that Scene v1 works

This is a validation guide. It lists what to run and what you should see. Details of the API and
data are in [contracts/](./contracts/) and [data-model.md](./data-model.md).

## Prerequisites

- Node 26 and Bun 1.4 for development.
- Docker, only for the self-hosting check (scenario 2).

## Run the checks

```bash
bun install
bun run check        # Biome lint + TypeScript in every workspace
bun run test         # Vitest in every workspace
bun run e2e          # Playwright, starts the server and client itself
```

All three must exit 0.

## Run it locally without Docker

```bash
bun run dev
```

Starts the server on port 3000 with an on-disk PGlite database under `./data`, and the web client
on port 5173. Open http://localhost:5173.

## Scenarios

1. **Write a script (User Story 1)**. Sign up, create a project with format "Film". Type
   `int. kitchen - night`, Enter, a line of action, Tab, `arjun`, Enter, a line of dialogue.
   Expect: the heading is upper-cased and styled as a scene heading, the cue is centred over the
   dialogue column, the status area says "Saved", the scene list shows one scene, the page count
   shows 1. Reload: the text is still there.
2. **Self-host (User Story 2)**. On a machine with Docker: `docker compose up -d`, open
   http://localhost:3000, sign up. Expect: you are admin and can open Admin settings. Run
   `docker compose restart`, reload: you are still signed in and your project is there.
3. **Share (User Story 3)**. As owner, create an invitation link with role "viewer". Open it in a
   second browser profile, sign up, accept. Expect: the script opens read-only. Open the
   project's address in a third profile with another account: "not found".
4. **Write together (User Story 4)**. Two editors in the same script. Expect: each sees the
   other's cursor with their name; typing appears within a second. Set one browser offline, type
   in both, go back online: both show the same text with both changes.
5. **Desk (User Story 5)**. Open the Desk. Click an empty spot and type. Drop an image and an
   audio file. Draw a stroke. Paste a web address. Switch to document view and edit the text.
   Switch back. Expect: the edit is on the board; audio plays; everything survives a reload.
6. **Characters (User Story 6)**. On a board create a character "Arjun", put a note and an image
   inside the frame. In the script start a cue with `AR`. Expect: ARJUN is offered. With the
   cursor in his scene, open the margin: his note and image are listed. Click his name in the
   margin: his board opens centred on his frame.
7. **In and out (User Story 7)**. Import `packages/script/tests/fixtures/sample.fountain`. Export
   Fountain: the text matches the fixture. Export PDF: Courier 12 pt, title page, page numbers
   from page 2. As owner, download the archive: it holds `script.fountain`, the boards, and every
   uploaded file.
