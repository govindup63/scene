// The revision paper colours (DESIGN.md), for anything the writer colours themselves.
export const REVISION_COLORS = [
	{ name: "Ink", value: "var(--color-rev-ink)" },
	{ name: "Blue", value: "var(--color-rev-blue)" },
	{ name: "Pink", value: "var(--color-rev-pink)" },
	{ name: "Yellow", value: "var(--color-rev-yellow)" },
	{ name: "Green", value: "var(--color-rev-green)" },
	{ name: "Goldenrod", value: "var(--color-rev-goldenrod)" },
	{ name: "Salmon", value: "var(--color-rev-salmon)" },
	{ name: "Cherry", value: "var(--color-rev-cherry)" },
] as const;

export type RevisionColorName = (typeof REVISION_COLORS)[number]["name"];
