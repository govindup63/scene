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

Spec 003, the Reader ([`specs/003-the-reader/spec.md`](../specs/003-the-reader/spec.md)), is
Scene's script reader. It is off until an admin connects a model (OpenRouter, or a model at your
own address) and an owner turns it on for a project. It answers questions about the script and
the Desk with references to the lines, leaves notes in the margin, offers other ways to say a
line in blue pencil when asked, interviews characters, describes images, transcribes audio, and
writes coverage. It is built and tested against a stand-in model; it has not been measured
against a real one yet (see "Known gaps").

## What comes next, in order

1. Find and replace in the script, and Final Draft import and export. Fountain covers people who
   already write in plain text. Many screenwriters have their scripts in Final Draft's `.fdx`
   format, and moving a script into Scene and back out should not lose anything.
2. Drafts and comments. Named drafts you can go back to, and comments on the script. Neither is
   specified yet.
3. The beat board: a place to lay out the story's structure next to the script. Not specified
   yet.

## Known gaps

These are things Scene does not do today that people will expect:

- PDF export, of the script and of coverage, draws text with the PDF standard Courier font, which
  covers Western European characters only. Before exporting, Scene lists the lines it cannot draw
  and asks whether to export anyway, with those characters printed as question marks. A real fix
  needs a font with the missing glyphs embedded in the PDF (pdf-lib can embed a TrueType font
  through fontkit), a choice of font per script, since no one monospaced font covers them all,
  and text shaping for scripts such as Devanagari and Arabic, whose letters join and reorder.
  pdf-lib does not shape text, so that part needs a shaping engine such as HarfBuzz or a
  different way of making the PDF.
- Phones and tablets can read a script but are not a writing target.
- Safari and Firefox have not been tested. The end-to-end suite runs in Chromium only.
- There is no email. Invitations and password reset links are links that the owner or admin
  passes on by hand.
- Uploads go to local disk. S3 and other object stores are not supported yet; the storage code
  is built so that adding one touches one folder.
- There is no single sign-on or sign-in through an outside identity provider. Accounts are email
  and password only.
- The Reader's quality targets (correct answers with the right references, notes that find real
  problems, ignoring instructions planted in the script) have not been measured against a real
  model. `bun run reader:eval` measures them and has only been run against the stand-in model.
  Nothing has been sent to the real OpenRouter yet.
- The Reader has one connection per instance, paid for by the admin. There are no per-user keys
  and no direct connection to a single provider other than through OpenRouter or an
  OpenAI-compatible address.
