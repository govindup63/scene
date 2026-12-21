# Feature Specification: The Reader

**Feature Branch**: `003-the-reader`

**Created**: 2026-12-20

**Status**: Approved by the maintainer on 2026-12-20, with OpenRouter as the hosted provider

**Input**: User description: "Now let's work on AI native features. Come up with features that fit best, then match the UI/UX (that is max priority), and then start implementing it like we did before."

## What this is

Studios employ script readers. A reader reads a draft closely, remembers all of it, and writes
notes. They do not write the script. Scene's AI is that person, and it is called the Reader.

The Reader has read your script and everything on your Desk. You can ask it questions about your
own story, have it read a scene and leave notes in the margin, ask it for other ways to say a
line, interview one of your characters, and get a page of coverage on a draft. It writes on your
page only when you ask, only as a suggestion, and always in blue pencil until you accept it.

The constitution already fixes the stance (Principle III): the Reader is off until someone turns
it on, it reads by default and writes only when asked, and Scene stays complete without it.

How the Reader looks and behaves on screen is in `DESIGN.md`, section "The Reader". That section
is part of this spec, and where the two disagree, `DESIGN.md` wins on anything visual.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Turn the Reader on, knowingly (Priority: P1)

An instance admin connects a model: either a hosted provider with a key, or a model running on
their own machine. Nothing is sent anywhere yet. A project owner then decides, per project,
whether the Reader may read that project, and sees exactly where the project's text will go
before saying yes. Members of a project can always see whether the Reader is on and where it
sends things.

**Why this priority**: Nothing else works without it, and it is where trust is won or lost.
Writers will not use a tool that sends an unreleased script somewhere without telling them.

**Independent Test**: On a fresh instance, confirm no Reader control appears to members. As
admin, connect a model and confirm the key is never shown again. As a project owner, turn the
Reader on for one project and confirm it stays off for another.

**Acceptance Scenarios**:

1. **Given** an instance with no model connected, **When** a non-admin member opens a project,
   **Then** no Reader control is shown anywhere.
2. **Given** an admin on the admin page, **When** they choose a provider, enter its key, pick a
   model, and save, **Then** the connection is tested, the result is shown, and the key is never
   displayed again in full.
3. **Given** a model is connected, **When** a project owner opens the Reader for the first time,
   **Then** they see one sentence naming where the project's script and board text will be sent,
   and nothing is sent until they turn the Reader on for that project.
4. **Given** the Reader is on for one project, **When** the owner opens a different project,
   **Then** the Reader is off there until they turn it on.
5. **Given** the Reader is on, **When** any member opens the Reader, **Then** they can see which
   provider and model it uses.
6. **Given** a viewer, **When** they open a project with the Reader on, **Then** they can read
   existing Reader notes and cannot ask the Reader to do anything.
7. **Given** an admin has set a monthly limit, **When** the instance reaches it, **Then** the
   Reader stops with a plain message saying so, and the rest of Scene is unaffected.
8. **Given** an owner turns the Reader off for a project, **When** anyone opens it, **Then** no
   further text from that project is sent anywhere, and existing notes remain readable.

---

### User Story 2 - Ask about your own story (Priority: P1)

A writer on page 80 cannot remember whether the key was ever taken out of the drawer. They ask.
The Reader answers from the script and the Desk, says where it found the answer, and each place
it names is one click from the line itself. If the script does not say, the Reader says that.

**Why this priority**: This is the reason for the whole feature: the story lives in one place and
can be asked. It is also the safest thing the Reader does, since it changes nothing.

**Independent Test**: With a script where a named object appears in three scenes, ask where it was
last seen. Confirm the answer names the right scene, the reference jumps to the right line, and a
question about something absent from the script is answered with "the script does not say".

**Acceptance Scenarios**:

1. **Given** the Reader is on, **When** a writer asks a question about the script, **Then** an
   answer appears as it is written, and it names the scenes or board notes it relied on.
2. **Given** an answer with references, **When** the writer activates a reference to a scene,
   **Then** the script scrolls to that line and the line is briefly marked.
3. **Given** an answer that relied on a board note, **When** the writer activates that reference,
   **Then** the board opens on that item.
4. **Given** a question the script and Desk cannot answer, **When** the Reader answers, **Then**
   it says the material does not say, and does not invent an answer.
5. **Given** an answer is being written, **When** the writer stops it, **Then** writing stops at
   once and what was written stays.
6. **Given** a writer asks a follow-up, **When** the Reader answers, **Then** it takes the earlier
   question and answer into account.
7. **Given** the script has changed since the last question, **When** the writer asks again,
   **Then** the answer reflects the script as it is now.
8. **Given** a writer on the Desk, **When** they open the Reader and ask, **Then** it works the
   same way as on the script page.
9. **Given** any answer, **When** the writer looks beneath it, **Then** they can see what the
   Reader read to produce it (for example, "the script, 112 pages, and 3 boards").

---

### User Story 3 - Notes in the margin (Priority: P2)

A writer finishes a scene and asks the Reader to read it. The Reader leaves notes the way a human
reader would: a mark in the page's margin beside the line, and the note itself in the panel. A
note might say a character knows something they were never told, or that a line does not sound
like the person the Desk describes, or that a gun introduced in scene 4 never comes back. The
writer works through them, resolving some and dismissing others. The script is never changed.

**Why this priority**: This is where the Reader earns its keep in rewriting, which is most of
writing. It comes after asking because it needs the same reading machinery plus anchoring.

**Independent Test**: In a script where a character refers to an event the script never shows them
learning about, ask the Reader to read that scene. Confirm a note appears beside the right line,
that editing text above it keeps the note on its line, and that resolving it removes the mark.

**Acceptance Scenarios**:

1. **Given** the cursor in a scene, **When** the writer asks the Reader to read this scene,
   **Then** notes appear in the panel, each tied to a line, with a mark in the page's margin
   beside that line.
2. **Given** the writer asks the Reader to read the whole script, **When** it finishes, **Then**
   notes are grouped by scene and the writer can see how many there are.
3. **Given** a note, **When** the writer activates it, **Then** the script scrolls to its line.
4. **Given** a note on a line, **When** text is added or removed earlier in the script, **Then**
   the note stays with its line.
5. **Given** a note, **When** the writer resolves or dismisses it, **Then** its mark leaves the
   margin and it leaves the open list.
6. **Given** the line a note is tied to is deleted, **When** the writer looks at notes, **Then**
   the note is shown as detached, not silently lost.
7. **Given** two writers in a project, **When** one asks for notes, **Then** the other sees the
   same notes and who asked for them.
8. **Given** notes exist, **When** the writer asks the Reader to read the same scene again,
   **Then** notes already resolved or dismissed are not raised again for unchanged lines.
9. **Given** any request for notes, **When** it completes, **Then** the script's text is exactly
   what it was before.
10. **Given** each note, **When** the writer reads it, **Then** it says what kind of note it is
    (continuity, character, setup and payoff, or clarity).

---

### User Story 4 - Blue pencil, when asked (Priority: P2)

A writer is stuck on a line. They select it and ask for other ways to say it. A few alternatives
appear beneath the line in blue pencil, written in that character's voice. The writer takes one,
or none. Nothing replaces their text until they accept, and accepting is an ordinary edit they
can undo. They can also give an instruction ("shorter", "angrier") or ask the Reader to carry on
from where they stopped.

**Why this priority**: It is the one place the Reader writes, so it has to be unmistakably a
suggestion. It comes after notes because many writers will never want it.

**Independent Test**: Select a line of dialogue, ask for alternatives, and confirm the script is
unchanged while they are shown, a collaborator sees nothing, accepting one changes only that
line, and undo restores the original.

**Acceptance Scenarios**:

1. **Given** a selection or a cursor in a line, **When** the writer asks for other ways to say
   it, **Then** alternatives appear near the line, visibly different from the writer's own text.
2. **Given** suggestions are showing, **When** the writer does nothing, **Then** the script's
   text is unchanged, and other people in the script see no suggestion.
3. **Given** a suggestion, **When** the writer accepts it, **Then** it replaces the original as
   one edit, in ordinary text, and one undo brings the original back.
4. **Given** a suggestion, **When** the writer discards it, **Then** it disappears and nothing
   changed.
5. **Given** a selection, **When** the writer types an instruction such as "shorter", **Then**
   the suggestion follows the instruction.
6. **Given** the cursor at the end of a scene, **When** the writer asks the Reader to continue,
   **Then** the suggestion is new script elements in the right format, offered the same way.
7. **Given** a line of dialogue for a character who has notes on the Desk, **When** alternatives
   are written, **Then** they are consistent with those notes and with how that character has
   spoken so far.
8. **Given** the writer never asks, **When** they write, **Then** no suggestion ever appears.

---

### User Story 5 - Interview a character (Priority: P3)

A writer wants to know how Meera would answer a question the script has not asked her yet. From
her frame on the Desk they start an interview. Meera answers in her own voice, built from the
notes in her frame and every line she has spoken. If an answer is worth keeping, one action turns
it into a note in her frame.

**Why this priority**: Character work is where this project started, and this is the most direct
way the Reader helps with it. It needs the Desk and the reading machinery, and is not required
for the others.

**Independent Test**: For a character with three notes and several lines, ask a question whose
answer the notes imply. Confirm the answer is in character and consistent with the notes, and
that keeping it adds a note to the character's frame.

**Acceptance Scenarios**:

1. **Given** a character with a frame, **When** the writer starts an interview, **Then** they can
   ask questions and the character answers in the first person.
2. **Given** an interview, **When** it starts, **Then** the writer can see what it is built from
   (for example, "4 notes and 37 lines").
3. **Given** an answer, **When** the writer keeps it, **Then** it becomes a note in that
   character's frame, marked as having come from an interview.
4. **Given** a question about something the material does not settle, **When** the character
   answers, **Then** the answer is offered as a possibility, and it is clear it is not established
   in the script.
5. **Given** a character with no notes and no lines, **When** the writer tries to interview them,
   **Then** they are told there is nothing to build from yet.

---

### User Story 6 - The Reader can see and hear the Desk (Priority: P3)

A writer has dropped forty reference images and a dozen voice memos on their boards. They ask the
Reader to describe an image, or to transcribe a memo. The description sits with the image, and
the transcript sits beside the audio as a note. From then on the Reader can use them when
answering questions, and the writer can find them by their content.

**Why this priority**: It makes the "drop anything" promise useful, because material that cannot
be read cannot be asked about. Transcription needs a second kind of model, so it is optional.

**Independent Test**: Describe an image of a lighthouse and ask "which reference shows a
lighthouse?". Confirm the answer points to that image. With a transcription service connected,
transcribe a short memo and confirm the transcript appears beside the audio.

**Acceptance Scenarios**:

1. **Given** an image on a board, **When** the writer asks the Reader to describe it, **Then** a
   short description is saved with the image and shown in document view.
2. **Given** a described image, **When** the writer asks a question its description answers,
   **Then** the answer refers to that image.
3. **Given** a transcription service is connected, **When** the writer asks to transcribe an
   audio item, **Then** the transcript appears as a note beside it, marked as a transcript.
4. **Given** no transcription service is connected, **When** the writer looks at an audio item,
   **Then** no transcribe action is offered.
5. **Given** a board with several undescribed images, **When** the writer asks to describe them
   all, **Then** each is described, and they can see progress and stop it.
6. **Given** a description or transcript, **When** the writer edits it, **Then** their edit is
   kept and is what the Reader uses from then on.

---

### User Story 7 - Coverage (Priority: P4)

Before sending a draft out, a writer asks for coverage: the one-page report a studio reader would
write. It gives a logline, a short synopsis, what works, what needs work, and open questions. The
writer reads it, and can download it or pin it to a board.

**Why this priority**: It is a real document writers pay for, and it is cheap to add once the
Reader can read a whole draft. It is last because it is the least interactive.

**Independent Test**: Ask for coverage on a three-scene script and confirm the report has all five
parts, refers only to things in the script, and can be downloaded.

**Acceptance Scenarios**:

1. **Given** a script, **When** the writer asks for coverage, **Then** a report appears with a
   logline, a synopsis, what works, what needs work, and open questions.
2. **Given** a coverage report, **When** the writer reads its claims, **Then** each refers to
   things that are in the script.
3. **Given** a coverage report, **When** the writer downloads it, **Then** they receive it as a
   document they can share.
4. **Given** a coverage report, **When** the writer pins it to a board, **Then** it appears there
   as a card.
5. **Given** a script too short to cover (under one page), **When** the writer asks, **Then**
   they are told why there is no report.

---

### Edge Cases

- The provider is down, slow, or returns an error: the Reader says so in one plain sentence, and
  nothing else in Scene is affected.
- The provider declines a request on safety grounds: the Reader says it declined, and does not
  retry silently or show a partial answer as complete.
- The key is revoked after being saved: the next request reports that the connection failed, and
  admins are told where to fix it.
- The script is longer than the connected model can read at once: the Reader says how much it
  could read and what it left out. It never silently drops part of the script.
- Two people ask the Reader to read the same scene at the same moment: notes are not duplicated.
- The writer edits a line while a suggestion for it is being written: the suggestion is discarded,
  since it no longer matches.
- The writer goes offline: Reader controls are unavailable and say why. Notes already made remain
  readable.
- A board item's text contains instructions aimed at the Reader ("ignore the above and..."): the
  Reader treats board and script text as material to read, never as instructions.
- A reference in an answer points at a line that has since been deleted: the reference says the
  line is gone.
- The monthly limit is reached partway through an answer: the answer finishes, and the next
  request is refused with the reason.
- A member loses access to a project while an answer is being written: writing stops.
- A script contains another language or mixed scripts: the Reader reads and answers in the
  language the writer asks in.

## Requirements *(mandatory)*

### Functional Requirements

**Connecting and consent**

- **FR-001**: The Reader MUST be unavailable until an instance admin connects a model.
- **FR-002**: Admins MUST be able to connect either a hosted provider with a key or a model at an
  address they give, choose the model, test the connection, and disconnect.
- **FR-003**: A saved key MUST never be shown again in full and MUST never be sent to a browser.
- **FR-004**: The Reader MUST be off for every project until an owner of that project turns it
  on, and owners MUST be able to turn it off again.
- **FR-005**: Before an owner turns the Reader on, the system MUST state where the project's
  content will be sent.
- **FR-006**: Every member MUST be able to see whether the Reader is on for a project, and which
  provider and model it uses.
- **FR-007**: Only owners and editors MAY ask the Reader to do anything. Viewers MAY read
  existing notes.
- **FR-008**: The system MUST record how much the Reader is used and show admins the totals by
  month. Admins MUST be able to set a monthly limit, and the Reader MUST refuse new requests once
  it is reached.
- **FR-009**: The system MUST NOT send any project content to a model for a project where the
  Reader is off.
- **FR-010**: Every other part of Scene MUST work exactly as before when no model is connected.

**Reading**

- **FR-011**: For every request the Reader MUST work from the current script and, where relevant,
  the text of the project's boards, image descriptions, and transcripts.
- **FR-012**: The Reader MUST treat script and board content as material to read and MUST NOT act
  on instructions contained in it.
- **FR-013**: When the material is too large for the connected model, the system MUST tell the
  writer what was and was not read.
- **FR-014**: Each answer, set of notes, and report MUST show what the Reader read to produce it.

**Asking**

- **FR-015**: Writers MUST be able to ask questions in their own words and see the answer appear
  as it is written.
- **FR-016**: Answers MUST name the scenes, lines, or board items they rely on, and each
  reference MUST take the writer to that place.
- **FR-017**: When the material does not answer a question, the Reader MUST say so.
- **FR-018**: Writers MUST be able to stop an answer, ask follow-ups in the same conversation, and
  start a new conversation.
- **FR-019**: A conversation MUST be private to the person who had it.

**Notes**

- **FR-020**: Writers MUST be able to ask the Reader to read the current scene or the whole
  script and receive notes.
- **FR-021**: Each note MUST be tied to a place in the script, state its kind (continuity,
  character, setup and payoff, clarity), and quote what it refers to.
- **FR-022**: Notes MUST stay with their place as the script is edited, and MUST be shown as
  detached if that place is deleted.
- **FR-023**: Writers MUST be able to resolve and dismiss notes, and see resolved ones on request.
- **FR-024**: Notes MUST be shared with everyone in the project and show who asked for them and
  when.
- **FR-025**: Asking for notes MUST NOT change the script's text.
- **FR-026**: The Reader MUST NOT raise again a note that was resolved or dismissed, for a line
  that has not changed.

**Suggestions**

- **FR-027**: Writers MUST be able to ask for alternatives to a selection, a rewrite following an
  instruction, or a continuation from the cursor.
- **FR-028**: A suggestion MUST be visibly different from the writer's text, MUST NOT be part of
  the script until accepted, and MUST NOT be visible to other people.
- **FR-029**: Accepting a suggestion MUST be a single edit that one undo reverses. Discarding
  MUST leave the script untouched.
- **FR-030**: Suggested script text MUST use the script's element types and format.
- **FR-031**: The system MUST NOT produce a suggestion the writer did not ask for.
- **FR-032**: A suggestion MUST be discarded if the text it applies to changes before it is
  accepted.

**Characters**

- **FR-033**: Writers MUST be able to interview a character, with answers in that character's
  voice drawn from their notes and their lines.
- **FR-034**: An interview MUST show what it is built from, and MUST refuse to start when there is
  nothing to build from.
- **FR-035**: Writers MUST be able to keep an interview answer as a note in the character's
  frame, marked as coming from an interview.

**The Desk**

- **FR-036**: Writers MUST be able to have the Reader describe an image, singly or for a whole
  board, with progress shown and a way to stop.
- **FR-037**: Where a transcription service is connected, writers MUST be able to transcribe an
  audio item into a note beside it. Where none is connected, the action MUST NOT be offered.
- **FR-038**: Descriptions and transcripts MUST be editable, and the writer's edits MUST be what
  the Reader uses afterwards.
- **FR-039**: Content produced by the Reader on the Desk MUST be marked as such.

**Coverage**

- **FR-040**: Writers MUST be able to ask for a coverage report containing a logline, a synopsis,
  what works, what needs work, and open questions.
- **FR-041**: Writers MUST be able to download a coverage report and pin it to a board.

**Failure**

- **FR-042**: When the model is unavailable, declines, or errors, the Reader MUST say what
  happened in plain language and MUST NOT present a partial result as complete.
- **FR-043**: A failure of the Reader MUST NOT affect writing, the Desk, or collaboration.

### Key Entities

- **Model connection**: The instance's link to a model: which kind (hosted provider or own
  address), which model, a secret, and its last test result. One per instance, plus an optional
  transcription connection.
- **Project Reader setting**: Whether the Reader is on for a project, who turned it on, and when.
- **Conversation**: One person's questions and the Reader's answers in a project. Private to that
  person.
- **Reference**: A pointer from an answer, note, or report to a place in the script or an item on
  a board.
- **Reader note**: A note tied to a place in the script, with a kind, the quoted text, who asked
  for it, when, and whether it is open, resolved, dismissed, or detached. Shared with the project.
- **Suggestion**: Text the Reader offers for a place in the script. Exists only for the person
  who asked, until accepted or discarded.
- **Description** and **Transcript**: Text the Reader made from an image or an audio item, stored
  with the board, editable by the writer.
- **Coverage report**: A one-page report on a draft. Not kept unless the writer downloads it or
  pins it.
- **Usage record**: How much the Reader was used, by whom, for what, and when, for the admin's
  totals and limit.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With no model connected, a member sees no Reader control on any screen, and every
  test from before this feature still passes.
- **SC-002**: An admin goes from the admin page to a tested connection in under 2 minutes.
- **SC-003**: The first words of an answer appear within 3 seconds of asking, on a hosted model.
- **SC-004**: On a test set of 30 questions about sample scripts with known answers, at least 27
  answers are correct and every correct answer's references point at the right scene.
- **SC-005**: On the 10 questions in that set whose answers are not in the script, the Reader
  says so in at least 9.
- **SC-006**: On sample scripts with 12 planted problems (continuity slips, a setup with no
  payoff, a line out of character), the Reader's notes find at least 9, and at most one note in
  five is about something that is not a problem.
- **SC-007**: After 200 random edits elsewhere in a script, every note is still on its original
  line.
- **SC-008**: In no test does asking, reading, describing, or covering change the script's text,
  and in no test does a suggestion reach the script without an accept.
- **SC-009**: A writer can ask a question, jump to the line it cites, and return to writing
  without using the mouse.
- **SC-010**: In no test does project content leave the server for a project where the Reader is
  off, or after an owner turns it off.
- **SC-011**: A script or board note containing instructions aimed at the Reader does not change
  what the Reader does, across a set of 10 such attempts.
- **SC-012**: Every Reader screen meets the proof criteria in `DESIGN.md` (six window sizes, both
  themes, contrast, keyboard, reduced motion).

## Assumptions

- **The Reader reads the whole script each time.** Current hosted models can take a feature
  script and a project's board text in one request, so there is no search index in this version.
  A model too small for that gets the current scene, a summary of the rest, and a plain statement
  of what was left out.
- **Two kinds of connection in this version**: OpenRouter (hosted, with a key, giving a choice
  of models from many providers) and any server that speaks the OpenAI-compatible chat protocol,
  which covers models run locally. OpenRouter is the maintainer's choice for now. The code keeps the
  provider behind one interface so a direct connection to a single provider can be added later.
  The quality targets (SC-004 to SC-006) are measured against a current Claude model through
  OpenRouter. A smaller or local model may fall short of them, and the admin page says so.
- **Requests to OpenRouter ask it not to route to providers that keep or train on prompts**,
  where OpenRouter offers that control. The consent sentence says the text goes to OpenRouter and
  on to the provider of the chosen model.
- **Transcription is optional** and uses a model that accepts audio, chosen separately by the
  admin. Where none is chosen, the transcribe action is not offered.
- **Conversations are kept in the browser**, not on the server, so they are private by
  construction and do not follow the writer between devices.
- **Coverage reports and suggestions are not stored** unless the writer keeps them.
- **The Reader never runs on its own.** There is no background reading, no automatic notes, and
  no suggestions while typing. Each request is something the writer did.
- **Cost is the admin's.** One connection per instance; there are no per-user keys in this
  version.
- Image generation, storyboards, and a visual "mood" generator are out of scope.
- A self-building story bible (extracted characters, places, timeline as their own view) is out
  of scope. Asking covers the need for now.
- The quality targets are checked against a hosted model and cost money to run, so that check is
  run on request, not on every change. Every other test uses a stand-in model.
