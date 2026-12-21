<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/logo-light.svg">
    <img alt="Scene" src="docs/assets/logo-light.svg" width="236">
  </picture>
</p>

<p align="center">
  An open-source script editor with boards for your story notes beside it, that you run on your own server.
</p>

<p align="center">
  <a href="https://github.com/govindup63/scene/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/govindup63/scene/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="Licence: AGPL-3.0" src="https://img.shields.io/badge/licence-AGPL--3.0-17171a"></a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/script-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/script-light.png">
  <img alt="The Page in Scene: the kitchen scene of a film script on a Letter sheet, with the list of seven scenes and their lengths in eighths on the left" src="docs/assets/script-light.png">
</picture>

## Why Scene

When I write a script, the script is never the only thing. There are notes about the people in it,
pictures of places, a voice memo of how a line should sound, a list of things that have to happen
in act two. For me those lived in five different apps, and none of them knew the script existed.

The references were always one window too far away. I'd be writing a scene with three people in
it and have to go and find what I'd decided about each of them. So in Scene the notes sit on a
board next to the page, and the characters on that board are the same characters who speak in
the script.

The other thing that bothered me was where the work lives. Most writing tools keep your script on
their servers, in their format. Scene runs on a machine you control, stores everything in
Postgres and a folder of files, and exports plain Fountain, PDF, and a full archive whenever you
ask.

Scene is early: version one works and is tested, but few people have run it yet, and some of the
self-hosting steps (backups, upgrades) have not been tried for real.

## What it does today

### The Page

A script editor for film, television, stage plays, and audio drama. Scene headings, action, cues,
dialogue, parentheticals, and transitions are formatted as you type, and Tab and Enter move
between them. The sheet is a Letter page, with page breaks and page numbers where the printed script would have
them. There's a
scene list with lengths in eighths, character and location completion, a title page, and a focus
mode that hides everything but the page. Work saves on its own.

<img alt="Focus mode: only the script page, with the line being written near the middle of the window and no bars or panels" src="docs/assets/focus-light.png">

### The Desk

Boards beside the script. Double-click anywhere and type an index card, tagged in a revision
colour. Drop in images, audio (shown as a ring waveform you can scrub), files, and links, draw on
the board, and join things with arrows. A project can have as many boards as you like, and each
board can also be read as a document, in an order you choose.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/desk-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/desk-light.webp">
  <img alt="The Desk, showing a board for a short film called Low Tide: a tension chart, a colour script of photographic stills for its seven scenes, character frames for Nell, August, and Tomas, each with an archival photograph pinned as reference and four index cards tagged in colour, a map of how the three are tied together, a foghorn sound shown as a ring waveform, a link, a row of six photographs (a lighthouse at dawn, a Fresnel lens, a lighthouse on rocks at low tide, a spiral stair, a lighthouse beam at night, and a keeper's kitchen), a ring drawn in red pencil, and arrows between them" src="docs/assets/desk-light.webp">
</picture>

<img alt="Closer in on the same board: the frames for August and Tomas with their reference photographs and index cards, part of the colour script, a link, a note, the foghorn's ring waveform with an arrow to a photograph of a keeper's kitchen, and the row of photographs along the bottom: a lens, a lighthouse on rocks at low tide, a spiral stair, a beam at night, and the kitchen" src="docs/assets/desk-detail-light.webp">

<img alt="The same board read as a document: the logline, a note to fix, the key to the card colours, the tension chart, and the colour script of photographic stills, one after another in a single column" src="docs/assets/desk-document-light.webp">

### Characters link the two

A character is a frame on a board, and the notes and pictures inside the frame belong to them.
While you write, the margin beside the page shows everyone who speaks in the current scene, with
their notes. Ctrl-click a cue (⌘-click on a Mac) to go to that character's frame. Rename a
character and Scene offers to update their cues in the script.
[This screenshot](docs/assets/script-dark.png) shows the margin open, in the dark theme.

### Writing together

One instance holds many accounts. Owners invite people to a project as editors or viewers with a
link, and the server checks those roles on every read and write. Several people can type in the
same script at once and see each other's cursors; edits made offline merge when the connection
comes back.

<img alt="The project list: five projects with their format, your role, and when they were last edited" src="docs/assets/projects-light.png">

### The Reader

A script reader, the person a studio pays to read a draft closely and write notes. It is off
until an admin connects a model (through [OpenRouter](https://openrouter.ai) with a key, or a
model running at your own address) and an owner turns it on for a project, after being told
where the text would go. Then you can ask it about your own story ("where was the key last
seen?") and follow each place it names to the line; have it read a scene and leave short pencil
marks in the margin with notes beside them; select a line and ask for other ways to say it,
shown beneath the line in blue pencil until you accept one; interview a character from their
frame; have it describe images and transcribe audio on the Desk; and get a page of coverage on a
draft. It writes on the page only when asked, and never in ink until you accept.

How far to trust it: it is built and tested end to end against a stand-in model that answers by
rule, which proves the machinery (consent, references that follow their lines, notes for
everyone, suggestions nobody else sees, failures in one plain sentence). It has not yet been
measured against a real model. The quality targets, and the script that measures them, are in
[`specs/003-the-reader/`](specs/003-the-reader/) and
[`docs/development.md`](docs/development.md#run-the-evaluation). How to connect a model is in
[`docs/self-hosting.md`](docs/self-hosting.md#connect-a-model-for-the-reader).

### Your work stays yours

Import a Fountain file. Export Fountain, or a PDF in Courier 12 pt with a title page and page
numbers. As owner, download an archive with the script, every board, every uploaded file, and the
Reader's notes.

### Self-hosted

One `docker compose up -d` starts Scene and Postgres. There's no account to create anywhere else
and no key to get; a model key is needed only if you want the Reader. The first account on an instance is its admin, and the admin decides
whether anyone can sign up or only people with an invitation.

### What it does not do yet

No comments, named drafts, or beat board. No Final Draft (`.fdx`)
import or export, and no find and replace. Uploads go to local disk, not S3 or another object
store. Scene sends no email: invitations and password resets are links you pass on yourself.
PDF export covers Latin text only; Scene names the lines it cannot draw before it exports. Phones
and tablets can read a script but are not a writing target, and only Chromium has been tested.
The Reader has not yet been run against a real model. [`docs/roadmap.md`](docs/roadmap.md) says
what comes next.

## Try it

You need Docker with the Compose plugin.

```bash
git clone https://github.com/govindup63/scene.git
cd scene
docker compose up -d
```

Open http://localhost:3000 and sign up. The first account becomes the admin.

Another address or port, HTTPS behind a proxy, backups, upgrades, and every setting are in
[`docs/self-hosting.md`](docs/self-hosting.md).

## Contribute

Help is welcome: bug reports, fixes, and features that start as a spec. [`CONTRIBUTING.md`](CONTRIBUTING.md) explains how a change goes from
an issue to a merged pull request. Issues labelled
[good first issue](https://github.com/govindup63/scene/labels/good%20first%20issue) are a good
place to start.

- [`docs/development.md`](docs/development.md): set up, run, and test Scene on your machine
- [`docs/architecture.md`](docs/architecture.md): how the server, the web client, and the packages fit together
- [`docs/roadmap.md`](docs/roadmap.md): what is planned and in what order

There are unit tests in every workspace and a Playwright end-to-end suite: `bun run test` and
`bun run e2e`.

Please read the [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md). Report security problems privately, as
[`SECURITY.md`](SECURITY.md) describes, not in a public issue. Changes are listed in
[`CHANGELOG.md`](CHANGELOG.md).

## How it is built

Work starts as a written spec, which becomes a plan and a task list, using
[Spec Kit](https://github.com/github/spec-kit). Version one is
[`specs/001-writing-workspace/`](specs/001-writing-workspace/): the user stories, the data model,
and the API contracts. The Reader is [`specs/003-the-reader/`](specs/003-the-reader/). How the interface looks and why, from the colours to the keyboard, is in
[`DESIGN.md`](DESIGN.md). The rules every change follows are in [`AGENTS.md`](AGENTS.md).

Underneath: a Hono server with Drizzle and Postgres (PGlite in development), Hocuspocus and Yjs for live editing, a
React client with Tiptap for the Page and React Flow for the Desk, and the AI SDK for the
Reader's connection to a model.

## Repository map

```text
.
├── apps/
│   ├── server/      Hono API, live editing at /collab, Drizzle schema and migrations
│   └── web/         React client: the Page, the Desk, projects, admin; Playwright tests in e2e/
├── packages/
│   ├── script/      Fountain parser and writer, format profiles, page layout, PDF export
│   └── shared/      Roles, permissions, and request schemas shared by server and web
├── specs/           Specs, plans, contracts, and tasks for each piece of work
├── docs/            Self-hosting, development, architecture, roadmap; images in assets/
├── scripts/         The screenshot script, the social preview page, and the Reader's evaluation
├── .github/         CI and release workflows, issue and pull request templates
├── .specify/        Spec Kit: the constitution, templates, and scripts
├── AGENTS.md        Working rules for people and coding agents
├── CONTRIBUTING.md  How to propose and make a change
├── DESIGN.md        How the interface looks and behaves, and why
├── Dockerfile       Image for the server and the built web client
└── docker-compose.yml  Scene plus Postgres 17
```

## Licence

Scene is free software under the GNU Affero General Public License, version 3 (AGPL-3.0). The full
text is in [`LICENSE`](LICENSE).

In practice: you can use Scene, change it, and run your own instance for anyone you like. If you
run a changed version as a service that other people use over a network, you have to offer those
people the source of your changes under the same licence.

Copyright (C) 2026 Govind Pandey.

Image credits: the photographs on the sample boards in the screenshots are public domain or CC0,
and are not covered by the AGPL. Each one's source, author, and licence is listed in
[`scripts/showcase/photos/CREDITS.md`](scripts/showcase/photos/CREDITS.md).
