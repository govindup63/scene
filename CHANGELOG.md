# Changelog

All notable changes to Scene are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

Scene will follow [semantic versioning](https://semver.org/spec/v2.0.0.html) from 1.0.0 on. Until
then it is 0.x: any minor release (0.1 to 0.2) can change behaviour, the API, or the data in ways
that need you to read these notes before you upgrade. Database migrations run on their own at
start-up in every release; anything you have to do by hand is written under that release.

## [Unreleased]

## [0.1.0] - 2026-12-21

The first release.

### Added

- The Page: a script editor for film, television, stage play, and audio drama. Scene headings,
  action, character cues, dialogue, parentheticals, transitions, and shots are formatted as you
  type; Tab and Enter move between element types. Character and location completion, a scene
  list with lengths in eighths, a title page, page breaks with page numbers on a Letter sheet,
  and focus mode. Text pasted from a word processor or a PDF, one element per line, is sorted
  into elements with the same rules as typing; text with blank lines between elements is read as
  Fountain.
- The Desk: freeform boards beside the script. Notes as index cards with tag colours, images,
  audio shown as a ring waveform you can click and scrub, files, links, drawing, and arrows that
  attach to items and follow them. A document view shows the same items in an order you choose.
  From the keyboard an item can be selected, moved with the arrow keys, and resized with Alt and
  the arrow keys.
- Characters: a character is a frame on a board. Character names feed the Page's completion, a
  margin beside the Page shows who speaks in the current scene, and a cue links to its frame.
  Renaming a character offers to update their cues in the script, and says that Undo in the
  script cannot reverse it.
- Accounts and sharing: the first account is the instance admin; the admin chooses open or
  invite-only sign-up and issues password reset links. Owners invite editors and viewers with
  invitation links. Roles are checked on the server for every HTTP request and every real-time
  connection, and non-members get "not found".
- Live editing: several people can type in one script or board at once and see each other's
  cursors. Edits made offline merge when the connection returns.
- Import and export: Fountain import, Fountain and PDF export, and a full project archive with
  every uploaded file and the Reader's notes (`reader-notes.json`). PDF export is in Courier and
  covers Latin text only; before exporting a script or coverage with other characters, Scene
  lists the lines that would print as question marks and asks whether to go ahead.
- The interface, specified in `DESIGN.md`: one 48 px top bar, light and dark themes or follow the
  system (the theme switch), IBM Plex Sans and Courier Prime bundled with the app, a shortcut
  sheet on `?`, and keyboard access to every control.
- The Reader, Scene's script reader (`specs/003-the-reader/`). Off until an admin connects a
  model on the admin page (OpenRouter with a key, or any OpenAI-compatible server at an address)
  and a project's owner turns it on, after being told where the text goes. Writers can ask about
  their script and boards with references that jump to the line, get notes in the margin, get
  other ways to say a line in blue pencil, interview a character, have images described (offered
  only when the model reads images) and audio transcribed, and get coverage of a draft. Usage is
  counted per month, with an optional limit. Built and tested against a scripted stand-in model;
  not yet measured against a real one. `bun run reader:eval` measures the quality targets by
  hand.
- `SCENE_READER_SCRIPTED`, which offers the scripted stand-in model, for automated tests only.
- Self-hosting: one Docker image that serves the API, the `/collab` WebSocket, and the web client,
  and a `docker-compose.yml` with Postgres 17. Nothing to configure before the first start.
- Contributor documents: `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md` (Contributor Covenant 2.1),
  `SECURITY.md`, the Developer Certificate of Origin, `AGENTS.md` with the working rules, and
  guides under `docs/` for development, architecture, self-hosting, and the roadmap.
- GitHub setup: CI for lint, types, unit, integration, and end-to-end tests and a Docker build;
  a sign-off check on pull requests; image releases to GitHub Container Registry on version
  tags; Dependabot; issue forms and a pull request template.
- Licensed under AGPL-3.0.

### Security

- The Reader's saved API key is encrypted with a key made from `AUTH_SECRET`. If the secret
  changes, the key can no longer be read: the Reader counts as not connected, and the admin page
  says the key has to be entered again.

### Upgrading

- If you ran Scene from `main` before this release, a migration adds the Reader's tables and
  columns (`0001_reader.sql`). It runs on its own at start-up. Nothing else is needed; the Reader
  stays off until an admin connects a model.

[Unreleased]: https://github.com/govindup63/scene/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/govindup63/scene/releases/tag/v0.1.0
