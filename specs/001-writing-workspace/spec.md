# Feature Specification: Scene Version One, the Writing Workspace

**Feature Branch**: `001-writing-workspace`

**Created**: 2026-12-18

**Status**: Draft

**Input**: User description: "An open-source, self-hostable, multi-user script writing platform. A proper script editor where anyone can come and write any kind of script. An open freeform board, like Figma's open screen, where I can design a character, write his name wherever I want, drop in references of any kind (image, audio, drawing), and switch the same content to a document-style view. A place to design the mood of the whole film or show. It must be useful to writers, not a flashy moodboard."

## What this version is

Version one is the smallest Scene that proves the idea: a script editor (the Page) that several
people can write in together, a freeform board (the Desk) beside it, and characters that connect
the two. Someone can install it on their own machine, invite collaborators, write a full script,
keep their references next to it, and take everything out again.

AI features are not in this version. They need the Page, the Desk, and the character links to
exist first, and they are the subject of the next spec.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Write a script on the Page (Priority: P1)

A writer signs in, creates a project, and lands on a blank page with the cursor ready. They type a
scene heading, action, a character name, and dialogue. The Page formats each element the way the
industry expects as they type, and they move between element types from the keyboard without
touching the mouse. Their work is saved without them doing anything. When they come back
tomorrow, it is all there.

**Why this priority**: This is the product. If the Page is not a place a writer would choose to
write, nothing else in Scene matters.

**Independent Test**: Sign in, create a project, type a two-page scene with headings, action,
dialogue, and a parenthetical using only the keyboard, close the browser, reopen it, and confirm
the scene is intact and correctly formatted.

**Acceptance Scenarios**:

1. **Given** a signed-in writer with no projects, **When** they create a project and name it,
   **Then** they see an empty script with the cursor in the first line and can start typing.
2. **Given** an empty line, **When** the writer types `INT. KITCHEN - NIGHT` and presses Enter,
   **Then** the line is formatted as a scene heading and the next line is ready for action.
3. **Given** the cursor on an action line, **When** the writer presses Tab, **Then** the line
   becomes a character cue, and pressing Enter after the name moves to dialogue.
4. **Given** a script where ARJUN has already spoken, **When** the writer starts a character cue
   with `AR`, **Then** ARJUN is offered as a completion.
5. **Given** a writer has typed for a minute and then closes the tab without any save action,
   **When** they reopen the project, **Then** everything they typed is there.
6. **Given** a script with several scenes, **When** the writer opens the scene list, **Then** they
   see every scene heading in order and can jump to any of them.
7. **Given** a script of any length, **When** the writer looks at the status area, **Then** they
   see an estimated page count that updates as they write.
8. **Given** a new project, **When** the writer picks a script format (film, television, stage
   play, audio drama), **Then** the Page uses the layout and element set for that format.

---

### User Story 2 - Run your own Scene (Priority: P2)

Someone who wants Scene for themselves or their writing group installs it on a machine they
control. One documented command brings it up. The first person to sign up becomes the admin.
The admin decides whether anyone can sign up or only invited people can.

**Why this priority**: Self-hosting is a founding requirement. If installing takes an afternoon of
debugging, the people this is built for will not get as far as the Page.

**Independent Test**: On a clean machine with only Docker installed, follow the install
instructions, open the address in a browser, create the first account, and confirm that account
can reach the admin settings.

**Acceptance Scenarios**:

1. **Given** a machine with Docker and no other setup, **When** the installer runs the one
   documented command, **Then** Scene is reachable in a browser and no outside account or service
   was needed.
2. **Given** a fresh instance with no accounts, **When** the first person signs up, **Then** that
   account is the instance admin.
3. **Given** an admin has set sign-up to invite only, **When** a stranger visits the sign-up page,
   **Then** they cannot create an account without an invitation.
4. **Given** a running instance with projects and uploaded files, **When** the instance is stopped
   and started again, **Then** every account, project, and file is still there.
5. **Given** a user has forgotten their password and no mail delivery is configured, **When** the
   admin issues a reset link for them, **Then** the user can set a new password with that link.

---

### User Story 3 - Share a project with other people (Priority: P2)

A project owner invites a co-writer and a producer. The co-writer can edit. The producer can read
but not change anything. The owner can change a person's role or remove them at any time.

**Why this priority**: Scripts are written and read by more than one person. Access control has to
be right before anyone trusts the tool with unreleased work.

**Independent Test**: With three accounts, have one create a project, invite the second as editor
and the third as viewer, and confirm the editor can change the script, the viewer cannot, and a
fourth account cannot open the project at all.

**Acceptance Scenarios**:

1. **Given** a project owner, **When** they invite someone by email address or by sharing an
   invitation link and choose a role, **Then** that person gains access with that role after
   accepting.
2. **Given** a member with the viewer role, **When** they open the script or a board, **Then**
   they can read everything and cannot change anything.
3. **Given** a signed-in user who is not a member of a project, **When** they try to open it by
   its address, **Then** they are refused and learn nothing about its contents.
4. **Given** an owner removes a member, **When** that person next tries to open the project or is
   currently in it, **Then** their access ends within a few seconds.
5. **Given** a project with one owner, **When** that owner tries to leave or demote themselves,
   **Then** they are stopped until another owner exists.

---

### User Story 4 - Write together at the same time (Priority: P3)

Two writers are in the same script. Each sees the other's cursor and name, and each other's typing
as it happens. Nobody's work overwrites anyone else's. If one of them loses their connection on a
train, they keep writing, and their work merges in when the connection returns.

**Why this priority**: Writing rooms and writing partners are common, and "who has the latest
version" is the problem this removes. It comes after the single-writer experience is right.

**Independent Test**: Open the same script in two browsers with two accounts, type in both at
once, confirm both end with identical text, then take one offline, type in both, reconnect, and
confirm both sets of changes are present.

**Acceptance Scenarios**:

1. **Given** two editors in the same script, **When** one types, **Then** the other sees the text
   appear within about a second, along with the first writer's cursor and name.
2. **Given** two editors typing in different scenes at the same time, **When** both stop, **Then**
   both see the same script containing both sets of changes.
3. **Given** an editor who has lost their connection, **When** they keep writing and the
   connection later returns, **Then** their offline changes are merged with what others wrote, and
   they were shown that they were offline in the meantime.
4. **Given** two editors working on the same board, **When** one moves a card, **Then** the other
   sees it move.

---

### User Story 5 - Keep a Desk of references (Priority: P3)

A writer opens the Desk, an open surface with no fixed layout. They click anywhere and type. They
drag in photos, a voice memo, a link. They draw a quick sketch of a room. They move things around
until it makes sense to them. A project can have as many boards as they like: one per character,
one for the mood of the whole film, one for a location. When they want to read a board from top to
bottom, they switch it to document view and see the same content as a tidy page, and edits made
there show up on the board.

**Why this priority**: This is where the writer thinks. It comes after the Page and sharing
because a desk without a script next to it is a moodboard, which is the thing Scene is not.

**Independent Test**: Create a board, add text in three places, drop in an image and an audio
file, draw a sketch, rearrange them, switch to document view and edit a text item, switch back,
and confirm the edit appears on the board and everything survives a reload.

**Acceptance Scenarios**:

1. **Given** an empty board, **When** the writer clicks an empty spot and types, **Then** text
   appears at that spot and stays there.
2. **Given** a board, **When** the writer drags image files onto it, **Then** each image appears
   where it was dropped and can be moved and resized.
3. **Given** a board, **When** the writer drops an audio file onto it, **Then** it appears as a
   card they can play in place.
4. **Given** a board, **When** the writer chooses the drawing tool and draws, **Then** the drawing
   stays on the board as an item they can move or delete.
5. **Given** a board, **When** the writer pastes a web address, **Then** it appears as a link card
   showing the address and a title.
6. **Given** a board with several items, **When** the writer switches to document view, **Then**
   they see the same items as a readable top-to-bottom page, and editing text there changes the
   same item on the board.
7. **Given** a file of a kind Scene cannot preview, **When** the writer drops it on a board,
   **Then** it is kept as an attachment card they can download later.
8. **Given** a project, **When** the writer creates boards named "Arjun", "Mood", and "The
   house", **Then** all three are listed and each keeps its own contents.
9. **Given** a board, **When** the writer pans and zooms, **Then** the surface extends in every
   direction with no visible edge.
10. **Given** two items on a board, **When** the writer picks the arrow tool and drags from one
    item to the other, **Then** an arrow joins them and stays joined when either item is moved.
11. **Given** a board, **When** the writer drags the arrow tool across empty board, **Then** a
    free arrow is left exactly where it was drawn.

---

### User Story 6 - Characters connect the Desk and the Page (Priority: P4)

A writer marks an area of a board as the character Arjun. From then on, Arjun is offered when they
start a character cue in the script. While they write a scene Arjun is in, a margin beside the
Page shows Arjun's notes and reference images from the Desk, so they do not have to leave the
script to remember what he wants. One click takes them from his name in the script to his board.

**Why this priority**: This link is what makes the Desk useful to writing, and it is the
foundation the later AI features build on. It needs both the Page and the Desk to exist first.

**Independent Test**: Create a character on a board with a note and an image, write a scene in
which that character speaks, and confirm the margin shows the note and image while the cursor is
in that scene, and that clicking the character's name opens their board.

**Acceptance Scenarios**:

1. **Given** a board, **When** the writer creates a character and names it, **Then** the character
   exists in the project and the items the writer places in its area belong to it.
2. **Given** a character named Arjun exists, **When** the writer starts a character cue in the
   script, **Then** ARJUN is offered even if he has never spoken in the script.
3. **Given** the cursor is in a scene where Arjun and Meera speak, **When** the writer opens the
   margin, **Then** it lists Arjun and Meera with their notes and reference images.
4. **Given** a character cue in the script that matches a character, **When** the writer
   activates the name, **Then** they are taken to that character's place on the Desk.
5. **Given** a name spoken in the script that has no character yet, **When** the writer opens the
   margin, **Then** they are offered a one-step way to create that character.
6. **Given** a character is renamed on the Desk, **When** the writer confirms the rename, **Then**
   they are asked whether to update the name everywhere it appears in the script.

---

### User Story 7 - Take your work out and bring work in (Priority: P4)

A writer exports their script as a PDF in standard format to send to a producer, and as Fountain
to open in another screenwriting tool. They can also download the whole project, boards and files
included, as a single archive. A writer arriving from another tool imports an existing Fountain
file and continues working on it in Scene.

**Why this priority**: Writers will not put real work into a tool they cannot leave. It is last
only because there has to be something to export first.

**Independent Test**: Import a known Fountain file, confirm it appears correctly formatted,
export it as Fountain and compare the text with the original, export as PDF and confirm it follows
standard script layout, then download the project archive and confirm it contains the script and
every uploaded file.

**Acceptance Scenarios**:

1. **Given** a script, **When** the writer exports as PDF, **Then** they receive a document in
   standard layout for the chosen format, with a title page and page numbers.
2. **Given** a script, **When** the writer exports as Fountain, **Then** they receive a plain text
   file that another Fountain-aware tool opens with the same scenes, action, and dialogue.
3. **Given** a Fountain file from another tool, **When** the writer imports it into a project,
   **Then** the script appears with every element correctly recognised.
4. **Given** a project with boards and uploaded files, **When** an owner downloads the project
   archive, **Then** it contains the script, every board's content, and every uploaded file in
   their original form.
5. **Given** a member with the viewer role, **When** they export the script, **Then** they can,
   because they can already read it.

---

### Edge Cases

- Two editors type on the same line at the same moment: both sets of characters are kept, and
  neither editor's cursor jumps.
- An editor has been offline for a long time and their access was removed while they were away:
  their unsent changes are not applied, and they are told why.
- An editor is offline and the project is deleted: on reconnect they are told the project is gone
  and are offered a download of their local copy of the script.
- A dropped file is larger than the instance's upload limit: the upload is refused with a message
  that states the limit, and nothing partial is left on the board.
- The instance runs out of disk space: uploads fail with a clear message, and script text keeps
  saving.
- Text is pasted from a word processor or another screenwriting tool: formatting that has no
  script meaning is dropped, and recognisable script elements are kept.
- A script reaches feature length (120 pages) or longer: typing stays responsive.
- A board holds hundreds of items: panning and zooming stay smooth.
- A character is deleted while their name still appears in the script: the script text is left
  untouched and the name simply no longer links anywhere.
- Two characters would have the same name: the second is refused with an explanation.
- An invitation link is opened by someone already signed in as a different person than intended:
  they see which account will join before they accept.
- The last admin of an instance tries to delete their account: they are stopped until another
  admin exists.

## Requirements *(mandatory)*

### Functional Requirements

**The Page**

- **FR-001**: The Page MUST support the standard script elements: scene heading, action,
  character cue, dialogue, parenthetical, transition, and shot.
- **FR-002**: Writers MUST be able to create and change element types using only the keyboard.
- **FR-003**: The Page MUST recognise an element type from what is typed where the convention is
  unambiguous (for example, a line starting with INT. or EXT. is a scene heading).
- **FR-004**: The Page MUST offer completions for character names and for scene locations already
  used in the script.
- **FR-005**: The Page MUST lay out each element with the margins, capitalisation, and spacing
  that are standard for the project's chosen script format.
- **FR-006**: Projects MUST offer at least these script formats: film, television, stage play,
  and audio drama.
- **FR-007**: All changes MUST be saved automatically, with no save action, and the writer MUST
  be able to see whether their latest changes are saved.
- **FR-008**: The Page MUST show an estimated page count and a navigable list of scenes.
- **FR-009**: The Page MUST support undo and redo that affect only the writer's own changes.
- **FR-010**: A project MUST support a title page (title, credit, authors, contact, draft date).

**Accounts and the instance**

- **FR-011**: People MUST be able to create an account with an email address and password and
  sign in and out.
- **FR-012**: The first account created on a new instance MUST become the instance admin.
- **FR-013**: Admins MUST be able to choose between open sign-up and invite-only sign-up, see the
  list of accounts, disable an account, and issue a password reset link for any account.
- **FR-014**: An instance MUST be installable with one documented command on a machine that has
  only a container runtime, and MUST NOT require an account with any outside service.
- **FR-015**: All accounts, projects, and uploaded files MUST survive a restart or upgrade of the
  instance.
- **FR-016**: Admins MUST be able to set a maximum upload size for the instance.

**Projects and sharing**

- **FR-017**: A signed-in user MUST be able to create, rename, and delete projects, and see a
  list of every project they belong to.
- **FR-018**: Every project MUST have members, each with exactly one role: owner, editor, or
  viewer.
- **FR-019**: Owners MUST be able to invite people by email address or invitation link, change a
  member's role, and remove a member.
- **FR-020**: The system MUST refuse every read and write that the caller's role does not allow,
  regardless of what the caller's browser sends.
- **FR-021**: Removing a member or lowering their role MUST take effect for an already-open
  session within a few seconds.
- **FR-022**: A project MUST always have at least one owner.
- **FR-023**: Deleting a project MUST require confirmation from an owner and MUST remove its
  script, boards, and uploaded files.

**Writing together**

- **FR-024**: Multiple editors MUST be able to edit the same script or board at the same time
  without losing each other's changes.
- **FR-025**: Each person in a script or board MUST be able to see who else is present and where
  they are working.
- **FR-026**: Editors MUST be able to keep working during a loss of connection, and their changes
  MUST merge when the connection returns.
- **FR-027**: The system MUST show a person clearly when they are offline or their changes have
  not yet reached the server.

**The Desk**

- **FR-028**: A project MUST support any number of named boards.
- **FR-029**: A board MUST be an unbounded surface that can be panned and zoomed.
- **FR-030**: Writers MUST be able to place these items anywhere on a board: text, image, audio,
  freehand drawing, link, and file attachment.
- **FR-031**: Writers MUST be able to add items by dragging files in, by pasting, and by clicking
  an empty spot and typing.
- **FR-032**: Writers MUST be able to move, resize, duplicate, and delete items, and select
  several at once.
- **FR-033**: Audio items MUST be playable in place, and image items MUST be viewable at full
  size.
- **FR-034**: Every board MUST offer a document view that presents the same items as a readable
  page, and text edits in either view MUST appear in the other.
- **FR-035**: Uploaded files MUST be readable only by members of the project they belong to.
- **FR-046**: Writers MUST be able to draw arrows on a board. An arrow end dropped on an item
  attaches to it and follows it when it moves; an arrow end dropped on empty board stays where it
  was put. Either end can be attached or free.
- **FR-048**: An audio item MUST show the sound as a waveform with the played part marked, the
  current time, and the total time. Writers MUST be able to play and pause, click anywhere on
  the waveform to jump there, drag along it to scrub, and see the time under the pointer while
  hovering. All of this MUST work from the keyboard as well.
- **FR-049**: Each person MUST be able to choose a light theme, a dark theme, or to follow their
  system setting. The choice MUST be remembered on that device and applied before the page first
  paints.
- **FR-047**: Writers MUST be able to select an arrow, move either end (attaching or detaching
  it), change its colour, and delete it. Deleting an item an arrow is attached to leaves the arrow
  in place with that end free.

**Characters**

- **FR-036**: Writers MUST be able to create a named character on a board and assign board items
  to that character.
- **FR-037**: Character names MUST be unique within a project.
- **FR-038**: Characters MUST be offered as completions for character cues on the Page.
- **FR-039**: While writing, a writer MUST be able to open a margin that shows the characters who
  speak in the current scene, with their notes and reference images from the Desk.
- **FR-040**: Writers MUST be able to go from a character's name in the script to that
  character's place on the Desk in one step.
- **FR-041**: When a character is renamed, the writer MUST be offered the choice to update the
  name throughout the script.

**In and out**

- **FR-042**: Any member MUST be able to export the script as PDF in standard layout and as
  Fountain.
- **FR-043**: Editors and owners MUST be able to import a Fountain file as a project's script.
- **FR-044**: Owners MUST be able to download a full project archive containing the script, all
  board content, and every uploaded file in its original form.
- **FR-045**: Exporting a script as Fountain and importing it again MUST produce the same script.

### Key Entities

- **User**: A person with an account on the instance. Has a name, an email address, and may be an
  instance admin.
- **Project**: One film, show, play, or other piece of writing. Has a name, a script format, one
  script, any number of boards, and members.
- **Membership**: Links a user to a project with a role: owner, editor, or viewer.
- **Invitation**: An offer to join a project with a given role, addressed to an email or carried
  by a link, which expires.
- **Script**: The text of the piece, made of ordered elements (scene heading, action, character
  cue, dialogue, parenthetical, transition, shot), plus a title page.
- **Scene**: A stretch of the script that starts at a scene heading. Derived from the script, not
  stored separately by the writer.
- **Board**: A named, unbounded surface inside a project that holds items.
- **Item**: One thing on a board: text, image, audio, drawing, link, or attachment. Has a
  position and size on the board and an order in document view. May belong to a character.
- **Character**: A named person in the story. Belongs to a project, lives on a board, owns items,
  and is linked to the cues in the script that use its name.
- **File**: An uploaded image, audio clip, or attachment, owned by a project.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A person with Docker installed goes from the install instructions to a signed-in
  admin account in under 10 minutes without consulting anything but those instructions.
- **SC-002**: A new writer goes from sign-in to typing the first line of a script in under 1
  minute.
- **SC-003**: A writer can type a full page of mixed action and dialogue without using the mouse.
- **SC-004**: In a 120-page script, typed characters appear with no delay the writer can
  perceive.
- **SC-005**: When two people edit the same script, each sees the other's changes within 1 second
  on a normal home connection.
- **SC-006**: After 10 minutes of two people editing the same script with one of them going
  offline and back twice, both end with identical scripts and no typed text is missing.
- **SC-007**: A board with 300 items pans and zooms without visible stutter.
- **SC-008**: A script exported as Fountain and imported again is identical to the original, for
  a test set of at least 20 varied scripts.
- **SC-009**: A reader familiar with industry scripts cannot tell an exported PDF from one made
  by an established screenwriting tool on layout alone.
- **SC-010**: No test in which a non-member or under-privileged member attempts to read or change
  project content succeeds.
- **SC-011**: A writer with a character on the Desk can see that character's notes while writing
  a scene without leaving the script.

## Assumptions

- **AI is out of scope for this version.** Asking questions of your own story, continuity
  checks, transcription of audio, and description of images come in the next spec. In this
  version audio is stored and played, not transcribed.
- **Later specs, in the order currently intended**: the AI reader and story memory; the beat
  board synced with the script; named drafts, draft comparison, and reader comments; production
  breakdowns and a pitch bible built from the Desk.
- A commenter role is not in this version because comments are not. It arrives with the drafts
  and comments spec.
- Document view orders items by an order the writer can change, starting from reading order on
  the board (top to bottom, then left to right).
- Page counts on screen are estimates. Exact page breaks are produced in PDF export.
- Email delivery is optional. Without it, invitations are shared as links and password resets are
  issued by an admin.
- Sign-in with an outside identity provider is not in this version.
- The target is a modern desktop browser. Phones and tablets can read but are not a writing
  target for this version.
- An instance is sized for a writing group or small studio: tens of users and up to about 10
  people in one script at once.
- Scripts are written in left-to-right languages in this version.
- Comic scripts and two-column audio-visual scripts are later format additions; the four formats
  in FR-006 are enough to prove that formats are pluggable.
- The licence (MIT or AGPL-3.0) is decided before the first public release and does not affect
  this spec.
