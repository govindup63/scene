import type { ReaderAnchor, ReaderAt } from "@scene/shared";
import type { EditorState } from "@tiptap/pm/state";
import * as Y from "yjs";

// What a suggestion is for, in document positions:
// - `words`: part of one line's text, from and to inside it;
// - `elements`: whole lines, from the start of the first to the end of the last;
// - `after`: one whole line, with the suggestion going after it (Continue from here).
export interface PencilTarget {
	kind: "words" | "elements" | "after";
	from: number;
	to: number;
}

// The whole elements holding positions `from` to `to`.
function wholeLines(state: EditorState, from: number, to: number) {
	const $from = state.doc.resolve(from);
	const $to = state.doc.resolve(to);
	return { from: $from.before(1), to: $to.after(1) };
}

// With a selection or a cursor in a line with text, Mod-J offers the blue pencil for it; with a
// cursor in an empty line it is null, and Mod-J asks the Reader instead.
export function pencilTarget(state: EditorState): PencilTarget | null {
	const { selection } = state;
	if (selection.$from.depth < 1 || selection.$to.depth < 1) return null;
	if (selection.empty) {
		if (selection.$from.parent.content.size === 0) return null;
		return {
			kind: "elements",
			...wholeLines(state, selection.from, selection.to),
		};
	}
	const { $from, $to } = selection;
	const sameLine = $from.index(0) === $to.index(0);
	const wholeLine =
		$from.parentOffset === 0 && $to.parentOffset === $to.parent.content.size;
	if (sameLine && !wholeLine)
		return { kind: "words", from: selection.from, to: selection.to };
	return {
		kind: "elements",
		...wholeLines(state, selection.from, selection.to),
	};
}

export function continueTarget(state: EditorState): PencilTarget {
	const { to } = state.selection;
	return { kind: "after", ...wholeLines(state, to, to) };
}

function anchor(position: Y.RelativePosition): ReaderAnchor {
	return Y.relativePositionToJSON(position) as ReaderAnchor;
}

// The range as the server reads it (contracts/reader.md, Suggestions): positions in the line's
// text for part of a line, otherwise the first and last whole elements. Continuing sends the
// line to continue from as both.
export function suggestRange(
	doc: Y.Doc,
	state: EditorState,
	target: PencilTarget,
): { from: ReaderAt; to: ReaderAt } {
	const content = doc.getXmlFragment("content");
	if (target.kind === "words") {
		const $from = state.doc.resolve(target.from);
		const element = content.get($from.index(0));
		const text = element instanceof Y.XmlElement ? element.get(0) : null;
		if (text instanceof Y.XmlText) {
			const start = $from.start(1);
			return {
				from: {
					anchor: anchor(
						Y.createRelativePositionFromTypeIndex(text, target.from - start),
					),
				},
				to: {
					anchor: anchor(
						Y.createRelativePositionFromTypeIndex(text, target.to - start),
					),
				},
			};
		}
	}
	const first = state.doc.resolve(target.from).index(0);
	const last = state.doc.resolve(target.to).index(0) - 1;
	const line = (index: number) => ({
		anchor: anchor(Y.createRelativePositionFromTypeIndex(content, index)),
	});
	if (target.kind === "after") return { from: line(last), to: line(last) };
	return { from: line(first), to: line(last) };
}
