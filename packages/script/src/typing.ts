import type { ElementType } from "./types";

const HEADING_PREFIX = /^(INT\.|EXT\.|EST\.|I\/E\.)/i;

export function detectElementType(
	text: string,
	previous: ElementType | null,
): ElementType | null {
	const line = text.trim();
	if (line === "") return null;
	if (HEADING_PREFIX.test(line)) return "scene_heading";
	if (line.endsWith("TO:") && line === line.toUpperCase()) return "transition";
	if (
		(previous === "character" || previous === "dialogue") &&
		line.startsWith("(") &&
		line.endsWith(")") &&
		line.length > 1
	) {
		return "parenthetical";
	}
	return null;
}

const ENTER: Record<ElementType, ElementType> = {
	scene_heading: "action",
	action: "action",
	character: "dialogue",
	parenthetical: "dialogue",
	dialogue: "action",
	transition: "scene_heading",
	shot: "action",
};

const TAB: Record<ElementType, ElementType> = {
	action: "character",
	character: "transition",
	dialogue: "parenthetical",
	parenthetical: "dialogue",
	scene_heading: "action",
	transition: "scene_heading",
	shot: "action",
};

// The inverse of TAB. Both scene_heading and shot go to action on Tab, so action goes back to
// scene_heading; nothing reaches shot by Tab, so Shift-Tab on a shot gives action.
const SHIFT_TAB: Record<ElementType, ElementType> = {
	character: "action",
	transition: "character",
	parenthetical: "dialogue",
	dialogue: "parenthetical",
	action: "scene_heading",
	scene_heading: "transition",
	shot: "action",
};

export function nextElementType(
	current: ElementType,
	key: "enter" | "tab" | "shift-tab",
	isEmpty: boolean,
): ElementType {
	if (key === "tab") return TAB[current];
	if (key === "shift-tab") return SHIFT_TAB[current];
	if (isEmpty && (current === "dialogue" || current === "character"))
		return "action";
	return ENTER[current];
}

export function normalizeCharacterName(cue: string): string {
	return cue
		.replace(/^\s*@/, "")
		.replace(/\^\s*$/, "")
		.replace(/\(.*?\)/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.toUpperCase();
}
