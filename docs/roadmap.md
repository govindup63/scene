# Where Scene is going

This is an explanation of what is built, what comes next and in what order, and what is known to
be missing. There are no dates. Scene has one maintainer, and the order matters more than the
timing.

Every item here gets its own spec before any code, following the process in
[`CONTRIBUTING.md`](../CONTRIBUTING.md#how-work-is-specified-here). If you want to work on one,
open an issue or comment on the existing one first.

## What is built

Spec 001, the writing workspace
([`specs/001-writing-workspace/spec.md`](../specs/001-writing-workspace/spec.md)), is version one:

- the Page, a script editor for film, television, stage, and audio drama;
- the Desk, freeform boards of notes, images, audio, files, links, drawings, and arrows;
- characters as frames on a board, linked to their cues in the script;
- accounts, an instance admin, invite-only sign-up, and projects shared with viewers, editors,
  and owners;
- live editing by several people at once, with offline edits merged on reconnect;
- Fountain import, Fountain and PDF export, and a full project archive;
- self-hosting with one `docker compose up -d`.

Spec 002, the interface redesign
([`specs/002-ui-refinement/tasks.md`](../specs/002-ui-refinement/tasks.md), with
[`DESIGN.md`](../DESIGN.md) as its source of truth), gave all of that one look: a single top bar,
light and dark themes, the Letter sheet with page numbers, index-card notes, a waveform for
audio, and keyboard access to every control.

## What comes next, in order

1. Find and replace in the script, and Final Draft import and export. Fountain covers people who
   already write in plain text. Many screenwriters have their scripts in Final Draft's `.fdx`
   format, and moving a script into Scene and back out should not lose anything.
2. An AI reader. It reads the writer's own material (the script and the Desk) and answers
   questions about it, flags problems, and describes or transcribes references. It
   writes script text only when the writer asks, and what it writes is a suggestion the writer
   accepts or throws away. It is off until an admin or a user supplies a provider, and Scene stays
   complete without it. This is principle III of the
   [constitution](../.specify/memory/constitution.md); the spec has to meet it.
3. Drafts and comments. Named drafts you can go back to, and comments on the script. Neither is
   specified yet.
4. The beat board: a place to lay out the story's structure next to the script. Not specified
   yet.

## Known gaps

These are things Scene does not do today that people will expect:

- PDF export draws text with the PDF standard Courier font, which has no glyphs outside Latin
  script. Scripts in Devanagari, Arabic, Chinese, and other scripts do not export to PDF
  correctly yet.
- Phones and tablets can read a script but are not a writing target.
- Safari and Firefox have not been tested. The end-to-end suite runs in Chromium only.
- There is no email. Invitations and password reset links are links that the owner or admin
  passes on by hand.
- Uploads go to local disk. S3 and other object stores are not supported yet; the storage code
  is built so that adding one touches one folder.
- There is no single sign-on or sign-in through an outside identity provider. Accounts are email
  and password only.
