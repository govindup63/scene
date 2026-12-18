<!--
Sync Impact Report
Version change: (template) → 1.0.0
Modified principles: none (first ratification)
Added sections: Core Principles I to VII, Technology Constraints, Development Workflow, Governance
Removed sections: none
Follow-up TODOs:
- TODO(LICENSE): MIT or AGPL-3.0 is not decided yet. Decide before the first public release.
-->

# Scene Constitution

Scene is an open-source, self-hostable writing tool for scripts of any kind. A script editor sits at
the center. A freeform desk for references, characters, and mood feeds it. These principles decide
what gets built and what gets turned down.

## Core Principles

### I. The Page Comes First

Scene is a tool for writing scripts. Every feature MUST make writing or rewriting a script easier,
and its spec MUST say how. The script editor MUST be fully usable by someone who never opens the
desk, never adds a reference, and never turns on AI. A feature that only makes the product look
impressive is rejected.

Rationale: the failure mode for this kind of product is a pretty moodboard that nobody writes in.

### II. Writers Own Their Work

A writer MUST be able to take everything out at any time: the script in an open text format
(Fountain), a print-ready PDF, and a full project archive that includes every uploaded file. No
feature may store work in a form that cannot be exported. Scene MUST NOT send project content to
any outside service unless a user or instance admin has explicitly configured that service.
Scene MUST NOT collect usage telemetry by default.

Rationale: writers distrust tools that lock them in or learn from their unfinished work.

### III. AI Reads; It Writes Only When Asked

AI features are off until an admin or user supplies a provider. By default AI acts as a reader and
a memory: it answers questions about the writer's own material, flags problems, and describes or
transcribes references. It MUST NOT insert or change script text unless the writer explicitly asks
for that action, and any text it produces MUST be shown as a suggestion the writer accepts or
discards. The product MUST remain complete and useful with AI turned off.

Rationale: the writer is the author. Help that takes over the page is not help.

### IV. Self-Hostable by Default

A person with Docker MUST be able to run a working instance with one documented command and no
account on any third-party service. Every external dependency (mail delivery, object storage,
single sign-on, AI provider) MUST be optional and MUST have a working default that runs on the
same machine. Configuration is done through environment variables with documented defaults.

Rationale: self-hosting that needs five outside accounts is not self-hosting.

### V. Multi-User from the First Line of Code

All content belongs to a project, and every project has members with roles. Every read and write
MUST be checked against the caller's role on the server; the browser is never trusted to enforce
access. Features MUST be designed for more than one person in the same project at the same time,
including two people editing the same thing.

Rationale: adding accounts and permissions to a single-user design later means rewriting it.

### VI. Tests First

For every code change, the test is written first, run, and seen to fail before the implementation
is written. A task is not done while any of its tests fail. A bug fix starts with a test that
reproduces the bug. Passing tests do not replace running the change for real: every change MUST
also be exercised at runtime (in the browser or against the running server) before it is reported
as done.

### VII. Keep It Simple

Build what the current spec asks for and nothing more. No abstractions for a single caller, no
feature flags, no code for imagined future needs. A new dependency needs a stated reason and MUST
have a license compatible with an open-source project. When two designs both satisfy the spec, the
one with fewer moving parts wins.

## Technology Constraints

- One repository holds everything (a monorepo): apps in `apps/`, shared code in `packages/`.
- TypeScript in strict mode for all application code.
- The server, the database, and file storage ship together as one Docker Compose file.
- Postgres is the system of record. Uploaded files go to local disk by default, with any
  S3-compatible store as an option.
- The script is stored so that it can always be written out as Fountain without loss of the
  writer's text.
- Secrets (database passwords, AI keys, signing keys) come from the environment and never appear
  in the repository or in anything sent to the browser.

## Development Workflow

- Work follows Spec Kit in order: constitution, spec, plan, tasks, implement. Code is not written
  for a feature whose spec has not been approved by the project owner.
- Each spec is split into user stories that can be built, tested, and shown on their own.
- The project's lint, type check, and test commands MUST pass before a task is reported as done.
- Commits are small, signed off (`git commit -s`), and describe the change plainly.
- When files are deleted, the file tree in `readme.md` is updated in the same change.
- Documentation is written in plain language, says which kind of doc it is (tutorial, how-to,
  reference, explanation), and uses real commands and real output.

## Governance

This constitution overrides other habits and conventions in the repository. Every plan MUST
include a check against these principles, and any deviation MUST be written down in the plan with
the reason and the simpler alternative that was rejected.

Amendments are made by editing this file through `/speckit-constitution`, with the project
owner's approval. Versions follow semantic versioning: MAJOR when a principle is removed or
redefined, MINOR when a principle or section is added, PATCH for wording.

**Version**: 1.0.0 | **Ratified**: 2026-12-18 | **Last Amended**: 2026-12-18
