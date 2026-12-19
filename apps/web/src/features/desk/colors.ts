import {
	REVISION_COLORS,
	type RevisionColorName,
} from "../../components/revision";

// Boards made before the revision colours stored these values for drawings and arrows. Each is
// shown as the revision colour nearest to it.
const LEGACY: Record<string, RevisionColorName> = {
	"#1d1b18": "Ink",
	"#8c3b2b": "Cherry",
	"#2f5f8a": "Blue",
	"#4d7a3a": "Green",
	"#c08a1e": "Goldenrod",
};

// Items store a revision colour's name. Anything else is read as its nearest revision colour, or
// as Ink when it is not one Scene ever wrote.
export function revisionName(stored: unknown): RevisionColorName {
	if (typeof stored !== "string") return "Ink";
	const named = REVISION_COLORS.find((color) => color.name === stored);
	if (named) return named.name;
	return LEGACY[stored.toLowerCase()] ?? "Ink";
}

export function revisionValue(name: RevisionColorName): string {
	return `var(--color-rev-${name.toLowerCase()})`;
}

// The CSS colour to draw a stored colour with. Ink is the theme's ink, so it reads on both boards.
export function colorValue(stored: unknown): string {
	return revisionValue(revisionName(stored));
}
