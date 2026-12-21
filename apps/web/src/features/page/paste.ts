import {
	detectElementType,
	type ElementType,
	elementsToPm,
	parseFountain,
	type ScriptElement,
} from "@scene/script";
import { Extension } from "@tiptap/core";
import { Fragment, Slice } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

export function pastedElements(text: string): ScriptElement[] {
	const clean = text.replace(/\r\n?/g, "\n").replace(/\t/g, " ");
	return looksLikeFountain(clean)
		? parseFountain(clean).elements
		: classifyLines(clean);
}

// Fountain separates elements with blank lines; only a cue, its parentheticals, and its
// dialogue sit on consecutive lines, so there are at most about two single breaks for each blank
// line. Text copied from a word processor or a PDF has one element per line and few blank lines.
function looksLikeFountain(text: string): boolean {
	const blank = text.match(/\n[ ]*\n/g)?.length ?? 0;
	const single = text.match(/[^\n ][ ]*\n(?=[ ]*[^\n ])/g)?.length ?? 0;
	return single <= 2 * blank;
}

// Repeated on every page of a PDF, and not part of the script.
const PAGE_FURNITURE = /^(\d+\.?|\(MORE\)|\(?CONTINUED:?\)?|CONTINUED:)$/i;
// A scene number printed before or after a heading in a PDF.
const SCENE_NUMBER = /^\d+[A-Z]?\s+|\s+\d+[A-Z]?$/g;
const ENDS_SENTENCE = /[.!?…:;"”')\]—-]$/;

// A character cue: capitals, with an optional extension such as (V.O.), and no full stop or
// other end punctuation, which an all-capitals line of action usually has.
function isCue(line: string): boolean {
	const name = line
		.replace(/\(.*?\)/g, "")
		.replace(/\^$/, "")
		.trim();
	return (
		/\p{Lu}/u.test(name) &&
		name === name.toUpperCase() &&
		name.length <= 40 &&
		!/[.!?,:;]$/.test(name)
	);
}

// Inline emphasis written in Fountain (*italic*, **bold**, _underline_) on one line. The "!"
// forces the line to be action, so Fountain does not reclassify it.
function runsOf(line: string): ScriptElement["content"] {
	return parseFountain(`!${line}`).elements[0]?.content ?? [{ text: line }];
}

// Each line is classified with the rules typing uses (detectElementType, a cue followed by
// dialogue, Enter after dialogue gives action). A line that carries on the one before it, as a
// PDF wraps a long line, is joined to it: the line before does not end a sentence, or both are
// dialogue at the same indent.
function classifyLines(text: string): ScriptElement[] {
	const lines = text
		.split("\n")
		.map((raw) => ({
			indent: raw.length - raw.trimStart().length,
			text: raw.trim(),
		}))
		.filter((line) => line.text !== "" && !PAGE_FURNITURE.test(line.text));
	const elements: ScriptElement[] = [];
	const texts: string[] = [];
	let previous: ElementType | null = null;
	let previousIndent = 0;
	lines.forEach((line, index) => {
		const withoutNumber = line.text.replace(SCENE_NUMBER, "");
		let type =
			detectElementType(withoutNumber, previous) ??
			detectElementType(line.text, previous);
		const value = type === "scene_heading" ? withoutNumber : line.text;
		const next = lines[index + 1];
		const after = next ? detectElementType(next.text, "character") : null;
		if (
			type === null &&
			next &&
			isCue(value) &&
			after !== "scene_heading" &&
			after !== "transition"
		)
			type = "character";
		const last = texts.length - 1;
		const continues =
			type === null &&
			(previous === "action" || previous === "dialogue") &&
			(!ENDS_SENTENCE.test(texts[last] ?? "") ||
				(previous === "dialogue" &&
					line.indent > 0 &&
					line.indent === previousIndent));
		if (continues) {
			texts[last] = `${texts[last]} ${value}`;
			previousIndent = line.indent;
			return;
		}
		if (type === null)
			type =
				previous === "character" || previous === "parenthetical"
					? "dialogue"
					: "action";
		elements.push({ type, content: [] });
		texts.push(value);
		previous = type;
		previousIndent = line.indent;
	});
	return elements.map((element, index) => ({
		...element,
		content: runsOf(texts[index] ?? ""),
	}));
}

function insertElements(view: EditorView, text: string) {
	const { state } = view;
	const { schema } = state;
	const { $from } = state.selection;

	if (!text.includes("\n")) {
		view.dispatch(state.tr.insertText(text).scrollIntoView());
		return;
	}
	const elements = pastedElements(text);
	if (elements.length === 0) return;
	const nodes = (elementsToPm(elements).content ?? []).map((block) =>
		schema.nodeFromJSON(block),
	);
	const tr = state.tr;
	const lineIsEmpty =
		state.selection.empty &&
		$from.depth >= 1 &&
		$from.parent.content.size === 0;
	if (lineIsEmpty) {
		const start = $from.before(1);
		const fragment = Fragment.from(nodes);
		tr.replaceWith(start, $from.after(1), fragment);
		tr.setSelection(
			TextSelection.near(tr.doc.resolve(start + fragment.size - 1), -1),
		);
	} else {
		tr.replaceSelection(new Slice(Fragment.from(nodes), 0, 0));
	}
	view.dispatch(tr.scrollIntoView());
}

// Everything pasted goes through Fountain, so only script elements and emphasis survive.
// Content copied from this editor keeps its elements and marks.
export const ScriptPaste = Extension.create({
	name: "scriptPaste",

	addProseMirrorPlugins() {
		const editor = this.editor;
		return [
			new Plugin({
				key: new PluginKey("scriptPaste"),
				props: {
					handlePaste(view, event) {
						if (!editor.isEditable) return false;
						const data = event.clipboardData;
						if (!data) return false;
						if (data.getData("text/html").includes("data-element="))
							return false;
						const text = data.getData("text/plain");
						if (text === "") return true;
						insertElements(view, text);
						return true;
					},
				},
			}),
		];
	},
});
