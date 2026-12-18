# Contract: `@scene/script`

Pure TypeScript. No DOM, no Node built-ins. Used by the web client and the server.

## Types

```ts
export type ElementType =
  | "scene_heading" | "action" | "character" | "dialogue"
  | "parenthetical" | "transition" | "shot";

export interface TextRun { text: string; bold?: true; italic?: true; underline?: true }
export interface ScriptElement { type: ElementType; content: TextRun[] }

export interface TitlePage {
  title?: string; credit?: string; authors?: string;
  source?: string; draftDate?: string; contact?: string;
}
export interface Script { titlePage: TitlePage; elements: ScriptElement[] }

export type FormatId = "film" | "tv" | "stage" | "audio";
export interface ElementLayout {
  indent: number;        // columns from the left edge of the text area (10 columns per inch)
  width: number;         // maximum columns per line
  uppercase: boolean;
  blankLinesBefore: number;
  align: "left" | "right" | "center";
}
export interface FormatProfile {
  id: FormatId; label: string;
  linesPerPage: number;
  elements: Record<ElementType, ElementLayout>;
  available: ElementType[];   // element types offered in this format
}
```

## Functions

```ts
// Fountain
export function parseFountain(text: string): Script;
export function serializeFountain(script: Script): string;
// Law: parseFountain(serializeFountain(s)) deep-equals s for every Script whose elements have
// non-empty, trimmed text and adjacent runs with different marks.

// ProseMirror JSON (node names: sceneHeading, action, character, dialogue, parenthetical,
// transition, shot; marks: bold, italic, underline; top node: doc)
export function elementsToPm(elements: ScriptElement[]): PmDoc;
export function pmToElements(doc: PmDoc): ScriptElement[];

// Typing help
export function detectElementType(text: string, previous: ElementType | null): ElementType | null;
export function nextElementType(current: ElementType, key: "enter" | "tab" | "shift-tab",
                                isEmpty: boolean): ElementType;
export function normalizeCharacterName(cue: string): string; // "arjun (V.O.)" -> "ARJUN"

// Structure
export interface SceneInfo { index: number; elementIndex: number; heading: string }
export function listScenes(elements: ScriptElement[]): SceneInfo[];
export function sceneAt(elements: ScriptElement[], elementIndex: number):
  { start: number; end: number; characters: string[] }; // normalized, in order of appearance
export function locations(elements: ScriptElement[]): string[]; // unique, for completion

// Formats and layout
export const FORMATS: Record<FormatId, FormatProfile>;
export interface LaidOutLine { text: string; indent: number; bold?: boolean; underline?: boolean }
export function layout(script: Script, format: FormatId): LaidOutLine[][]; // pages of lines
export function pageCount(elements: ScriptElement[], format: FormatId): number;

// PDF
export function renderPdf(script: Script, format: FormatId): Promise<Uint8Array>;
```

## Behaviour that must hold

- `detectElementType`: a line starting with `INT.`, `EXT.`, `INT./EXT.`, `I/E.` or `EST.` (any
  case) is a scene heading. A line in capitals ending in `TO:` is a transition. A line wrapped in
  parentheses directly after a character or dialogue is a parenthetical. Returns `null` when
  there is nothing to infer.
- `nextElementType` on Enter: scene_heading → action, action → action, character → dialogue,
  parenthetical → dialogue, dialogue → action, transition → scene_heading, shot → action. Enter
  on an empty dialogue or character line turns it into action. On Tab: action → character,
  character → transition, dialogue → parenthetical, parenthetical → dialogue, scene_heading →
  action, transition → scene_heading, shot → action. Shift-Tab reverses Tab.
- Layout keeps a character cue with at least one line of its dialogue on the same page, and marks
  dialogue split across pages with `(MORE)` and `(CONT'D)`.
- PDF: US Letter, 12 pt Courier, title page first when any title page field is set, page numbers
  at the top right from page 2.
