# Scene design system

This file is the source of truth for how Scene looks and behaves. If the code and this file
disagree, one of them is a bug. Change this file first, then the code.

## Where the look comes from

Scene's look is taken from the trade it serves, not from what currently looks tasteful. Every
choice below traces to something a screenwriter or a production office would recognise:

- A script is black Courier on white Letter paper. So the page is the only bright thing on
  screen, and everything else is quieter than it.
- Actors and readers mark scripts with a highlighter. So the one accent in the interface is
  highlighter yellow behind ink, used for "this is the current thing".
- Productions print each round of rewrites on a different paper colour: blue, pink, yellow,
  green, goldenrod, salmon, cherry. So those are the colours for anything the writer colours
  themselves (drawing, arrows, tags, people's cursors).
- Writers' rooms run on index cards. So notes on the Desk are index cards.
- Courier was drawn for IBM typewriters. So the script is set in Courier Prime, and the
  interface in IBM Plex Sans, from the same lineage.

What Scene must never look like: a warm cream page with serif headings and small capital labels,
a dashboard of same-sized cards, or anything with gradients, glass, or glow.

## Principles

1. The page wins. On the script screen nothing competes with the page for brightness, contrast,
   or position. Chrome is one slim bar and it can be hidden entirely.
2. Hierarchy comes from size and weight, not colour and boxes. If two things matter differently,
   they are set differently.
3. Loud in one place, quiet everywhere else. Yellow marks the current thing. It is never
   decoration.
4. Every control says what it does and how to do it from the keyboard. Tooltips carry shortcuts.
5. Nothing moves unless it explains a change of state. No looping motion anywhere, except audio
   that is actually playing.
6. Ink is the writer's. Blue pencil is the Reader's. The two are never confused, and the Reader
   never writes in ink.

## Colour

All colours are CSS custom properties defined once with `light-dark()`. Components never use a
literal colour.

| Token         | Light         | Dark          | Use                                             |
| ------------- | ------------- | ------------- | ----------------------------------------------- |
| `canvas`      | `#e9e9e6`     | `#101012`     | behind the page and behind the board            |
| `surface`     | `#f6f6f4`     | `#18181b`     | the top bar, side panels                        |
| `raised`      | `#ffffff`     | `#212125`     | menus, dialogs, cards, tooltips                 |
| `page`        | `#ffffff`     | `#1e1e21`     | the script sheet (dark paper in the dark theme) |
| `ink`         | `#17171a`     | `#e8e8e4`     | primary text, primary buttons, focus outlines   |
| `on-ink`      | `#ffffff`     | `#17171a`     | text on `ink`                                   |
| `ink-2`       | `#4a4a50`     | `#b4b4b0`     | secondary text                                  |
| `muted`       | `#68686f`     | `#8a8a90`     | tertiary text, placeholders                     |
| `rule`        | `#dadad6`     | `#2c2c31`     | hairlines, borders                              |
| `rule-strong` | `#858580`     | `#6b6b76`     | control edges (inputs, secondary buttons)       |
| `mark`        | `#ffe566`     | `#5c4b0a`     | highlighter: text selection                     |
| `on-mark`     | `#17171a`     | `#fbe9a3`     | text on `mark`                                  |
| `mark-tint`   | `mark` at 45% | `mark` at 70% | the wash behind the current row in a list       |
| `mark-edge`   | `#9e7e00`     | `#e6c84a`     | the current row's 3 px leading edge             |
| `danger`      | `#b3261e`     | `#f2867e`     | destructive actions, errors                     |
| `ok`          | `#1f7a4d`     | `#62c08e`     | saved state                                     |
| `scrim`       | ink at 32%    | black at 56%  | behind a dialog                                 |

A writer can choose a white page in the dark theme (a per-device preference). The default in dark
is dark paper.

Primary buttons are solid `ink` with the opposite text colour. There is no coloured primary
button. A disabled control is drawn at 65% opacity, the most that still keeps its label at 3:1.

`rule-strong` is dark enough to bound a control at 3:1 against every background a control sits
on, so it is too heavy for decoration: a scene's INT or EXT box, key caps, and the Desk's dot
grid use it at half strength.

The current row in a list (the scene the cursor is in, the open board) is marked with a 3 px
`mark-edge` along its leading side over a `mark-tint` wash, and its text stays `ink`. Until Wave C
it was a full `mark` row. That was the loudest block on the Script screen after the page itself,
and in the light theme yellow against the pale panel is 1.2:1, so the fill alone did not meet the
3:1 a state needs. The edge carries the state at 3.3:1 or more in both themes, the wash keeps the
highlighter's colour, and the row reads as marked rather than as a yellow button. The change is
instant, with no fade: a fade between two rows briefly showed both as current.

### Revision colours

For things the writer colours: drawing strokes, arrows, note tags, collaborator cursors.

| Name      | Light              | Dark               |
| --------- | ------------------ | ------------------ |
| Ink       | `var(--color-ink)` | `var(--color-ink)` |
| Blue      | `#3f6fd8`          | `#7ea2f0`          |
| Pink      | `#d8518b`          | `#ee8db5`          |
| Yellow    | `#9e7e00`          | `#e6c84a`          |
| Green     | `#2c8551`          | `#6cc48d`          |
| Goldenrod | `#b47413`          | `#e0a548`          |
| Salmon    | `#dc5734`          | `#f29a80`          |
| Cherry    | `#b8322f`          | `#e8706c`          |

Every swatch shown in a toolbar has a `rule-strong` outline so it reads on both themes.

Each light value is at least 3:1 against the light board, so a stroke or an arrow is always seen;
yellow, goldenrod, and salmon were darkened for this in Wave C, which makes the light yellow a
deep mustard. A collaborator's caret and avatar use their revision colour, picked from their id,
so the two always match. The caret's name label is set in `on-ink`, except on light pink, yellow,
goldenrod, and salmon, where it is set in `ink`: on each of them that is the text colour above
4.5:1. On the white page in the dark theme, carets take the light values.

Contrast floors: body text at least 7:1 on its background; secondary and tertiary text at least
4.5:1; placeholders and disabled labels at least 3:1; every control's edge and the focus outline
at least 3:1; text on `mark` at least 7:1; every revision colour at least 3:1 against the board.
These are measured by a script from the colours the browser paints (`apps/web/e2e/proof.spec.ts`
holds them to it), never judged by eye.

## Type

Two families, both bundled with the app as woff2. No font is loaded from an outside service.

- **IBM Plex Sans** for the interface. Weights 400, 500, 600.
- **Courier Prime** for the script and for anything that is script text shown elsewhere (scene
  headings in the scene list, cue names in the margin). Regular, bold, italic, bold italic.

There is no serif face.

| Token     | Size / line            | Weight                | Use                                |
| --------- | ---------------------- | --------------------- | ---------------------------------- |
| `display` | 28 / 34                | 600, tracking -0.01em | page titles (Projects, Admin)      |
| `title`   | 20 / 28                | 600                   | dialog titles, section titles      |
| `body`    | 14 / 20                | 400                   | default interface text             |
| `strong`  | 14 / 20                | 600                   | list item names, emphasised values |
| `label`   | 13 / 18                | 500                   | buttons, menu items, form labels   |
| `small`   | 12 / 16                | 400                   | metadata, hints, counts            |
| `script`  | 12pt / 12pt (one line) | 400                   | script text, at the page's zoom    |

Labels are sentence case. No all-capitals labels in the interface. (Script elements that are
capitals by convention stay capitals.) Numbers that line up or change use tabular figures.

## Space, shape, depth

- Spacing on a 4 px grid: 4, 8, 12, 16, 24, 32, 48. Related things sit 8 apart, groups 24 apart.
- Bars and panel headers share one grid: the top bar is 48 high; every row under it (the Script
  toolbar, the Desk's board bar, the Scenes, Margin, and Boards headers) is 44 high with a
  `rule` line under it, and its first text starts 16 from the panel's edge. A ghost control that
  starts a row (the element picker) is pulled out by its own padding so its text, not its hover
  box, lines up. The Script status strip is 36 high with the same 16 inset.
- Radius: 4 for controls, 8 for cards and menus, 12 for dialogs, 2 for the page.
- Depth has three levels, and a thing has exactly one:
  - flat: defined by a `rule` border or by its background alone
  - raised (menus, tooltips, floating toolbars, cards on the board): a 1 px `rule` border and a
    soft shadow, `0 1px 2px rgb(0 0 0 / 0.06), 0 4px 12px rgb(0 0 0 / 0.08)`
  - overlay (dialogs): `0 8px 32px rgb(0 0 0 / 0.18)` over a dimmed backdrop
- The page has its own shadow, tighter than a card's, so it reads as paper lying on the canvas.

Stacking order is a named scale used everywhere, lowest first: `base`, `sticky` (bars inside a
screen), `floating` (toolbars over a canvas), `menu`, `dialog`, `toast`. No raw z-index numbers.

## Motion

- Durations: 120 ms for hover and press, 180 ms for menus, tooltips, and tabs, 240 ms for dialogs
  and panels. Easing `cubic-bezier(0.2, 0, 0, 1)`.
- Menus and dialogs fade and move 4 px. Panels slide (the margin comes in from the right). The
  active tab marker slides between tabs.
- With reduced motion set, everything is instant, and nothing is ever left invisible.

## Icons

Lucide icons, 16 px in controls and 18 px in toolbars, 1.5 px stroke, `currentColor`. An icon-only
button always has an accessible name and a tooltip. An icon never appears as decoration.

## Components

One implementation of each, in `apps/web/src/components/`. Features do not restyle them.

- **Button**: `primary` (solid ink), `secondary` (raised with border), `ghost` (no border until
  hover), `danger`. Sizes `md` (32 px high) and `sm` (28 px). Icon-only variant is square.
- **Tooltip**: appears after 400 ms on hover, or at once on keyboard focus, and shows the name and
  the shortcut as key caps. Focus moved by the app (into a dialog, back to a trigger after a
  click) does not open one.
- **Menu**, **Dialog**, **Popover**: Radix primitives, `raised` or `overlay` depth, keyboard
  complete, focus returned to the trigger on close. A dialog opens with focus on its first field
  (the chosen option, for a set of choices), else on its primary action, else on the dialog
  itself; never on its Close button. A confirmation whose only action is destructive opens on the
  dialog, so Enter does not delete. A menu can hold a set of exclusive choices with a check
  beside the chosen one, as the role beside each member in Share does; the system's own dropdown
  is not used there. A choice between a few options with a line of explanation each, such as the
  role of an invitation, is a set of choice cards.
- **Toast**: bottom right, closed by its own Dismiss button or after six seconds. While a dialog
  is open, Escape closes the dialog, not the toast.
- **Segmented control**: for two or three exclusive views (Script | Desk, Free | Document, the
  theme switch). The selected segment sits on `raised`.
- **Field**: label above, 32 px input with a `rule-strong` border, error text below in `danger`.
- **Avatar**: a circle with initials, in the person's revision colour.
- **Key cap**: a small bordered box for shortcut keys.
- **Skeleton**: a still grey block in the shape of what is loading. It does not shimmer.
- **Empty state**: one line saying what this place is for and one action. No illustration.

Focus is always visible: a 2 px `ink` outline with a 2 px offset.

Browser surfaces are themed too: text selection uses `mark`, the caret is `ink`, scrollbars are
thin and use `rule-strong`, and `color-scheme` follows the theme.

## The frame

One bar, 48 px high, on `surface`, on every signed-in screen:

- Left: the Scene mark, then a breadcrumb. On the project list it reads "Projects". Inside a
  project it reads "Projects / _Project name_", and the name opens a menu (rename, format,
  settings, delete).
- Centre, inside a project: a segmented control, Script | Desk.
- Right: people present, Share, Export, the theme switch, the account menu (Admin lives here for
  admins). Share is a secondary button: nothing in the bar is solid ink, so nothing in it
  outweighs the page.

The same controls are in the same place on Script and Desk. Nothing appears or disappears when
switching between them. On a window too narrow for the breadcrumb, the breadcrumb is cut short;
the right-hand controls keep their size and the centre control never runs under them.

## The Page

- The sheet is a true Letter page in proportion, centred in the space left between any open side
  panels. It scales down to fit that space and is never clipped. A zoom control offers Fit, 100%,
  125%, 150%.
- Page breaks are shown where the layout puts them, with the page number at the top right of each
  new page, as on a printed script.
- The scene list shows, per scene: its number, an INT or EXT tag, the location, the time of day
  in `muted`, and its length in eighths of a page. The current scene has the `mark-edge` and
  `mark-tint` of a current row (see Colour).
- The element control is a compact button naming the current element; it opens a list of all
  elements with their shortcuts. Bold, italic, and underline are icon buttons.
- The character margin never moves the page sideways when it opens. Where the sheet would not fit
  between the scene list and the margin, the margin takes the scene list's place, and only where
  it still would not fit does the margin lie over the canvas as a drawer. At 1024 wide this means
  the margin replaces the scene list: the writer asked for the margin, and a sheet squeezed
  between two panels would be scaled down past easy reading. The margin slides in from the right.
  A drawer, the margin's or the Reader's, has a Close button, and Escape closes it, also with the
  cursor in the script once any completion list or blue pencil suggestion there has taken its
  Escape.
- Focus mode hides the bar and both side panels and keeps the line being written near the middle
  of the window. Escape leaves it.
- An empty script shows one quiet line of help in place of the first line, and it goes when
  typing starts.
- Pasted text with blank lines between its elements is read as Fountain. Text with one element
  per line, as a word processor or a PDF gives it, is classified a line at a time with the rules
  typing uses: headings, transitions, and parentheticals by their form, a line in capitals
  followed by another as a cue, the line after a cue as dialogue. A PDF's page numbers are
  dropped and its wrapped lines are joined again.
- Status (saved state, page count, zoom) sits in a slim strip at the bottom.

## The Desk

- The board is `canvas` with a faint dot grid that fades out when zoomed far out.
- Tools float at the bottom centre: Select, Text, Draw, Arrow, Character, Upload, each an icon
  with a tooltip and a single-letter shortcut (V, T, D, A, C, U). Colour swatches appear above
  the bar, only for tools that use colour. They were meant to sit beside it; above, the bar never
  moves when they appear and never runs into the zoom cluster on a narrow window.
- Several files dropped at once are laid out from the drop point in a near-square grid, 24 apart,
  each row as tall as its tallest item.
- Zoom sits at the bottom right: minus, a percentage that resets to 100% on click, plus, fit.
  The board fits its view once when it opens, after its content has arrived from the server (or
  from this device when offline).
- From the keyboard, Tab reaches an item and Enter selects it; the arrow keys move it and Alt
  with the arrow keys resizes it (Shift for larger steps). Its top-left corner stays put.
- Every item is a card on `raised` with the same radius, border, shadow, selection outline, and
  resize handles. A note is an index card: a 3 px rule along its top edge in its tag colour, and
  the tag colour can be changed from the revision colours.
- A character frame has a solid name tab and a faint tint of that character's colour.
- An empty board says, in one line, how to put the first thing on it.

## Other screens

- **Projects**: a list, not a grid of cards. Each row: name in `strong`, format, your role, and
  when it was last edited as a relative time. A first-time empty state with one action.
- **Sign in and sign up**: the form sits on a small sheet of `page`, and its heading is set as a
  scene heading in Courier Prime. This is the one place the interface quotes the script outright.
- **Admin**: plain sections, and accounts in a real table.

## The Reader

The Reader is Scene's AI. Its behaviour is specified in `specs/003-the-reader/spec.md`. This
section says how it looks, sounds, and sits in the interface.

### Who it is

A script reader: the person a studio pays to read a draft closely and write notes. It has read
everything and remembers it. It does not write your script. Every design choice below follows
from that one picture.

- It is called **the Reader**, in the interface and in the docs. Never "AI", "assistant",
  "copilot", or a mascot name.
- Its icon is a pair of reading glasses (Lucide `Glasses`). No sparkles, stars, wands, or robots,
  anywhere.
- It speaks plainly and briefly, like a colleague who has read the draft. No greetings, no
  enthusiasm, no apologies, no "As an AI". It says "The script does not say" when that is true.
- It never appears uninvited. Nothing the Reader does starts without the writer asking.

### Blue pencil

Editors mark copy in blue pencil. In Scene, **ink is yours and blue pencil is the Reader's**.
Anything the Reader wrote, and nothing else, is in pencil blue until the writer accepts it, at
which point it becomes ink.

| Token         | Light                    | Dark                      | Use                                                       |
| ------------- | ------------------------ | ------------------------- | --------------------------------------------------------- |
| `pencil`      | `#3565cf`                | `#7ea2f0`                 | Reader text on the page, margin marks, the Reader's label |
| `pencil-tint` | `rgb(53 101 207 / 0.08)` | `rgb(126 162 240 / 0.12)` | behind a pending suggestion                               |

`pencil` is the revision colour Blue, made a little darker in the light theme so that it meets
4.5:1 as text on the panel (4.96:1 on `surface`, 5.37:1 on `page`). Measured from the painted
colours (`apps/web/e2e/proof.spec.ts`), pencil text is 4.82:1 at its lowest, on a suggestion's
tint on the light page and on the white page in the dark theme; strokes and edges are 4.82:1 or
more against everything they are drawn on. The kinship is deliberate: a
writer who draws in Blue is using a blue pencil too. Pencil blue is never used for buttons, links,
focus outlines, or decoration. If something is pencil blue, the Reader wrote it.

### Where it lives

The right-hand panel on the script screen has two tabs, set as a segmented control in its header:
**Scene** (the character margin that already exists) and **Reader**. The Reader tab has two
parts, top to bottom: open notes, then the conversation with the ask field pinned at the bottom.

- A glasses `IconButton` in the Script toolbar opens the panel on the Reader tab. Shortcut
  `Mod-J`. It shows a small count when there are open notes.
- Beside it, for editors and owners once the Reader is on, a **Blue pencil** `IconButton`
  (Lucide `Pencil`, in `ink` like every toolbar icon) opens the blue-pencil popover at the
  cursor or selection. Shortcut `Mod-Shift-J`.
- On the Desk the same panel docks on the right, with the Reader tab only. No script is open on
  the Desk, so its notes are not listed there. When some are open, one quiet line at the top in
  `text-small` `muted` says how many ("2 open notes on the script.") with a **Show notes** link
  that opens the Script with the panel on the Reader tab. Notes are about lines, and a list of
  notes whose lines cannot be shown or followed would be a list of dead ends.
- The panel follows the margin's existing rules: it never moves the page sideways, and on narrow
  windows it takes the scene list's place or becomes a drawer.
- In focus mode the panel is hidden with everything else. `Mod-J` in focus mode opens a single
  ask field at the bottom of the window, and the answer appears above it; Escape dismisses it.

### Asking

- The ask field is one line that grows to four, with the placeholder "Ask about your script".
  Enter sends, Shift-Enter adds a line. While an answer is being written the send button becomes
  Stop.
- The writer's question is set in `text-body` on `surface`. The Reader's answer is set in
  `text-body` in `ink`, with a small glasses icon and the label "Reader" in `pencil` above it.
  Answers are prose, not bullet lists, unless the answer is a list.
- A reference is a chip set in `font-script`: `Sc. 12` for a scene, `Sc. 12, MEERA` for a line,
  and the board item's first words in `font-sans` for a board note. Activating a script reference
  scrolls the page to the line and puts the `mark` highlighter behind it for a moment, then fades
  it. Activating a board reference opens the board on that item.
- Under each answer, in `text-small` `muted`: what was read ("Read the script, 112 pages, and 3
  boards") and nothing else. The model name is shown once, in the panel header menu, not under
  every answer.
- An empty conversation shows three example questions as plain `ghost` buttons, written about
  scripts in general ("Where was a character last seen?", "What does a character want?", "Is
  anything set up and never paid off?"). Choosing one fills the field; it does not send.
- Text appears as it arrives. There is no typing cursor and no dots. Before the first words
  arrive, the label reads "Reading" with the glasses icon; that is the only waiting state.

### Notes

- At the top of the Reader tab: **Read this scene** (primary) and **Read the script**
  (secondary). Offline, both are unavailable, like the ask field.
- The notes take at most 40% of the panel's height and scroll inside it, so the conversation
  keeps most of the panel. At 60%, on a 1280 by 720 window two notes left the conversation about
  140 px.
- A note on the page is a short pencil stroke in the sheet's right margin beside its line, where
  a revision asterisk would go on a printed script. It is drawn in `pencil`, about 10 px tall, and
  is the only thing the Reader ever puts on the sheet without being asked for text. Hovering or
  focusing it shows the note in a popover; activating it selects the note in the panel. In focus
  mode the panel is hidden, so activating a stroke opens its notes beside it instead, with
  **Resolve** and **Dismiss** as ghost buttons and the keyboard on the first of them. Escape
  closes it and gives the keyboard back to the stroke; once its notes are resolved or dismissed
  it closes and the writer is back in the script.
- In the panel a note is a small card on `raised` with a 3 px `pencil` rule on its leading edge:
  the kind in `text-small` `muted` (Continuity, Character, Setup and payoff, Clarity), the note
  in `text-body`, the quoted line in `font-script` `text-small`, and two ghost actions, Resolve
  and Dismiss. Notes are grouped under scene headings set in `font-script`.
- Resolved and dismissed notes leave the list and the margin. A quiet "Show resolved" control at
  the bottom brings them back, greyed.
- A detached note (its line was deleted) keeps its card, loses its margin mark, and says "The
  line this was about is gone".
- Changing a line's element type (action to dialogue) does not detach its notes or make its
  references say the line is gone. The editor makes a new element for a retyped line; a note or
  reference whose element went is followed to the element next to it when that has exactly the
  same text. A retype that also changes the text (to a parenthetical, which drops typed
  parentheses) does detach it.

### Suggestions

- `Mod-Shift-J`, or the toolbar's Blue pencil, opens a small popover anchored to the line at the
  cursor or selection: a field ("Tell the Reader what to do") and three ghost actions above it,
  **Other ways to say this**, **Tighten**, and **Continue from here**. `Mod-J` opens it too when
  text is selected in the script; otherwise `Mod-J` asks, so the ask field is always one key
  away. In an empty line only **Continue from here** is offered, and the field's instruction
  goes with it.
- A suggestion appears directly beneath the text it is for, inside the sheet, formatted as script
  elements, in `pencil` on `pencil-tint`. The original text stays exactly as it was, above it.
  Several alternatives are stacked, each selectable. The chosen one has a 3 px `pencil` leading
  edge and no second tint: a tint on the tint took pencil text to 4.36:1. A pending suggestion
  makes its page longer than a Letter page until it is accepted or discarded; the page breaks
  are planned from the document, which it is not part of.
- A bar sits under the suggestion: **Accept** (primary, `Mod-Enter`), **Discard** (ghost,
  Escape), **Try again** (ghost). With several alternatives, Up and Down choose one.
- Accepting replaces the original with the chosen text in ink. There is no animation beyond the
  colour changing from pencil to ink.
- A pending suggestion is not in the document. Other people do not see it, it is not exported,
  and it is not saved.

### Interviews

- A character frame's name tab gains a glasses `IconButton`, "Interview". The margin's entry for
  a character has the same action.
- An interview opens the Reader panel with a header naming the character in their colour, and
  beneath it in `text-small` `muted`, what it is built from ("From 4 notes and 37 lines").
- The character's answers are set as script: their name as a cue and the answer as dialogue, in
  `font-script`, in `pencil`. The writer's questions stay in `font-sans`. The format's indents
  are halved in the panel; at the page's own proportions a line of dialogue held about fifteen
  characters.
- Each answer has one ghost action, **Keep as a note**. The note lands in the character's frame
  with a small glasses icon in its corner.

### The Desk

- A selected image offers **Describe** in the selection actions; a board's menu offers **Describe
  all images**. The description appears under the image in document view and as its alternative
  text, with a small glasses icon. It is editable in place.
- A selected audio card offers **Transcribe** when a transcription service is connected. The
  transcript appears as an index card joined to the audio card by an arrow, with a glasses icon
  in its corner.
- Describing a whole board shows one line of progress in the board bar ("Describing 7 of 40")
  with a Stop button. Stop is immediate: the image being described is cancelled, not finished.

### Coverage

- **Coverage** is an item in the Export menu, with the glasses icon.
- The report opens in a `lg` dialog as a sheet of `page`: a title set as a scene heading, then
  Logline, Synopsis, What works, What needs work, Questions, as `text-title` headings with
  `text-body` beneath. References are the same chips as in answers.
- Two actions: **Download** (PDF and Markdown) and **Pin to a board**.

### Consent and state

- **No model connected**: members see no Reader control at all. Admins see the toolbar button;
  it opens a popover with one sentence and a link to the admin page.
- **Connected, off for this project**: notes the Reader already made stay listed at the top of
  the tab, with their strokes in the margin, and can still be resolved or dismissed; nothing can
  be asked. Below them, the Reader tab shows one sentence saying where the
  project's script and board text would be sent ("to OpenRouter, which passes it to the provider of the model you chose" or "to the model
  at 192.168.1.20"), and, for owners, a primary button **Turn on the Reader for this project**.
  Editors and viewers see "The owner has not turned the Reader on".
- **On**: the panel header menu shows the provider and model, and for owners, **Turn off**.
- The admin page gains a **Reader** section: provider, key field (write-only, shown as "Saved,
  ending 4f2a" once set), model picker, **Test connection** with a plain result, the optional
  transcription connection, this month's use, and the monthly limit.

### When it goes wrong

One sentence in the panel, in `text-body` `ink`, with a ghost **Try again** where retrying could
help. No red banners, no error codes on screen, no stack traces.

| Situation                     | What the Reader says                                                   |
| ----------------------------- | ---------------------------------------------------------------------- |
| Provider unreachable          | "The Reader could not reach the model. Your script is unaffected."     |
| Provider declined             | "The Reader declined to answer that."                                  |
| Key rejected                  | "The connection to the model failed. An admin can fix it in settings." |
| Monthly limit                 | "This instance has reached its limit for the month."                   |
| Script too long for the model | "The Reader could only read scenes 1 to 84 of 120 with this model."    |
| Offline                       | "The Reader needs a connection. Your notes are still here."            |

### Motion

The Reader has one waiting state, the "Reading" label, and it does not pulse, spin, or shimmer.
Text arriving is the motion. The highlighter fade on a cited line takes 1.2 s and is instant
under reduced motion. While the highlighter is behind it, the cited line's text is `on-mark`, as
a selection's is, and fades back to `ink` with it: `ink` on `mark` is 6.93:1 in the dark theme,
under the 7:1 text on `mark` needs.

## Proof

A change to the interface is not done until (Wave C measured all of this; the repeatable parts
live in `apps/web/e2e/proof.spec.ts` and `page-design.spec.ts`, and for the Reader in
`reader-stories.spec.ts` and `apps/web/tests/reader-words.test.ts`):

- every existing test passes;
- at 1024x640, 1280x720, 1366x768, 1440x900, 1512x850, and 1920x1080, no screen scrolls sideways
  and the page is never clipped;
- contrast meets the numbers above in both themes, measured;
- every control can be reached and operated from the keyboard with a visible focus outline;
- with reduced motion set, nothing animates and nothing is hidden.
