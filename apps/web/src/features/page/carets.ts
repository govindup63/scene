import { revisionColor } from "../../components/Avatar";
import { REVISION_COLORS } from "../../components/revision";

type CaretUser = { id?: unknown; name?: unknown };

// The light theme's paper colours that only dark text reads on; on the others, and on every
// colour in the dark theme, the label's text is the colour that sits on ink.
const DARK_TEXT: ReadonlySet<string> = new Set(
	REVISION_COLORS.filter((color) =>
		["Pink", "Yellow", "Goldenrod", "Salmon"].includes(color.name),
	).map((color) => color.value),
);

// A person's caret is drawn in the colour their avatar has, from their id. The colour sent with
// their presence is a fixed hex for the editor's own checks, and is the same in both themes;
// this one follows the theme.
function colorOf(user: CaretUser): string {
	return revisionColor(typeof user.id === "string" ? user.id : "");
}

export function renderCaret(
	user: CaretUser & { color?: unknown },
): HTMLElement {
	const color = colorOf(user);
	const caret = document.createElement("span");
	caret.classList.add("collaboration-carets__caret");
	caret.style.borderColor = color;
	const label = document.createElement("div");
	label.classList.add("collaboration-carets__label");
	label.style.backgroundColor = color;
	label.dataset.text = DARK_TEXT.has(color) ? "ink" : "on-ink";
	label.textContent = typeof user.name === "string" ? user.name : "";
	caret.append(label);
	return caret;
}

export function renderSelection(user: CaretUser) {
	return {
		style: `background-color: color-mix(in srgb, ${colorOf(user)} 25%, transparent)`,
		class: "ProseMirror-yjs-selection",
	};
}
