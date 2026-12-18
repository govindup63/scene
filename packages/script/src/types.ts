export type ElementType =
	| "scene_heading"
	| "action"
	| "character"
	| "dialogue"
	| "parenthetical"
	| "transition"
	| "shot";

export interface TextRun {
	text: string;
	bold?: true;
	italic?: true;
	underline?: true;
}

export interface ScriptElement {
	type: ElementType;
	content: TextRun[];
}

export interface TitlePage {
	title?: string;
	credit?: string;
	authors?: string;
	source?: string;
	draftDate?: string;
	contact?: string;
}

export interface Script {
	titlePage: TitlePage;
	elements: ScriptElement[];
}

export type FormatId = "film" | "tv" | "stage" | "audio";

export interface ElementLayout {
	/** Columns from the left edge of the text area (10 columns per inch). */
	indent: number;
	/** Maximum columns per line. */
	width: number;
	uppercase: boolean;
	blankLinesBefore: number;
	align: "left" | "right" | "center";
}

export interface FormatProfile {
	id: FormatId;
	label: string;
	linesPerPage: number;
	elements: Record<ElementType, ElementLayout>;
	/** Element types offered in this format. */
	available: ElementType[];
}

export interface LaidOutLine {
	text: string;
	indent: number;
	bold?: boolean;
	underline?: boolean;
}

export interface SceneInfo {
	index: number;
	elementIndex: number;
	heading: string;
}

export const ELEMENT_TYPES: ElementType[] = [
	"scene_heading",
	"action",
	"character",
	"dialogue",
	"parenthetical",
	"transition",
	"shot",
];

export function plainText(content: TextRun[]): string {
	return content.map((run) => run.text).join("");
}
