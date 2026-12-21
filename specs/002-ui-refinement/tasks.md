# Tasks: interface redesign

**Source of truth**: `DESIGN.md` at the repo root. This file only orders the work.

**Why**: the maintainer found the interface clean but average. The audit found a flat type hierarchy
(one text size used for almost everything), a look that comes from no particular place, three
stacked bars taking 31% of a 1280x720 window, and six defects (listed in Wave A and B below).

**Rules that hold for every task**: tests first; no behaviour is removed; every control keeps an
accessible name, so existing tests keep finding it (where a name must change, change the test in
the same task and say so); `bun run check`, `bun run test`, and `bun run e2e` pass at the end of
each wave.

## Wave A: foundations and frame (the only work in `apps/web` at the time)

- [x] U01 Bundle IBM Plex Sans and Courier Prime as woff2 inside the app (no outside requests); remove the serif stack
- [x] U02 Replace the colour tokens in `src/styles/app.css` with the DESIGN.md set, keeping the theme switch's `light-dark()` structure and its behaviour; add type, spacing, radius, depth, motion, and stacking tokens; theme selection, caret, scrollbars
- [x] U03 Components in `src/components/`: Button, IconButton, Tooltip with key caps, Menu, Dialog, Popover, Segmented, Field, Avatar, KeyCap, Skeleton, EmptyState; move every existing use onto them
- [x] U04 Named stacking scale; fix the editor toolbar drawing above an open dialog
- [x] U05 The single 48 px top bar per DESIGN.md "The frame", with the theme switch as a segmented control; same controls in the same place on Script and Desk
- [x] U06 Redraw the favicon to match (ink page mark with a yellow highlight line)
- [x] U07 Tests: token presence, component behaviour, an end-to-end check that a dialog is above every bar, and that Script and Desk bars are identical in control positions

## Wave B: three parts in parallel, each in its own folder

**The Page (`src/features/page/`, `src/features/characters/margin*`)**

- [x] U10 Sheet at Letter proportion, centred between panels, scaled to fit, never clipped; zoom control (Fit, 100%, 125%, 150%)
- [x] U11 Page breaks with page numbers, placed by `layout()` from `@scene/script`
- [x] U12 Dark paper in the dark theme, with a per-device "white page" preference
- [x] U13 Scene list rows: number, INT or EXT tag, location, time of day, length in eighths; current scene on `mark`
- [x] U14 Element control as a compact button with a list of elements and shortcuts; icon buttons for bold, italic, underline; title page and margin as icon buttons with tooltips
- [x] U15 Margin that never moves the page; a drawer on narrow windows
- [x] U16 Focus mode with the written line kept near the middle; Escape leaves it
- [x] U17 Empty-script hint; bottom status strip (saved state, page count, zoom); completion popup on the component set
- [x] U18 Tests, including end-to-end: page not clipped at six window sizes with the margin open; focus mode hides and restores chrome; page numbers appear on a three-page script

**The Desk (`src/features/desk/`, `src/features/characters/frame*`)**

- [x] U20 Floating bottom toolbar with icons, tooltips, single-letter shortcuts; colour swatches from the revision colours, shown only for tools that use colour
- [x] U21 Zoom cluster bottom right with a percentage; dot grid that fades when zoomed out
- [x] U22 One card style for every item (radius, border, shadow, selection outline, handles); notes as index cards with a changeable tag colour
- [x] U23 Character frames with a solid name tab and a faint tint
- [x] U24 Board list as a slim collapsible rail; Free | Document as a segmented control; document view on the new type scale
- [x] U25 Audio card restyled to the card system (behaviour unchanged); arrows and drawings on the revision colours, mapping any old colour values to the nearest new one
- [x] U26 Empty-board state
- [x] U27 Tests, including end-to-end for the toolbar shortcuts and the note tag colour

**Other screens and feel (`src/features/auth/`, `projects/`, `admin/`, shared feedback)**

- [x] U30 Project list rows with relative last-edited time; empty state; create dialog on the component set
- [x] U31 Sign in, sign up, reset, invitation pages: form on a small page sheet with a scene-heading title in Courier Prime
- [x] U32 Members and settings on the component set; admin sections with an accounts table
- [x] U33 Skeletons in place of loading text; toasts restyled; a shortcut sheet opened with `?`
- [x] U34 Motion per DESIGN.md, off under reduced motion
- [x] U35 Tests for relative time, the shortcut sheet, and reduced motion

## Wave C: proof

- [x] U40 Measure every screen in both themes at the six window sizes in DESIGN.md "Proof": no sideways scroll, page never clipped; fix what fails
- [x] U41 Measure contrast for every text and control colour pair in both themes; fix what fails
- [x] U42 Keyboard pass: every control reachable with a visible focus outline; fix what fails
- [x] U43 Reduced-motion pass
- [x] U44 Look at every screen in both themes and list anything that still reads as default or uneven; fix it
- [x] U45 Update `readme.md` where the interface is described
