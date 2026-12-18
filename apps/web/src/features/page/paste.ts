import { elementsToPm, parseFountain, type ScriptElement } from "@scene/script";
import { Extension } from "@tiptap/core";
import { Fragment, Slice } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";

export function pastedElements(text: string): ScriptElement[] {
	const clean = text.replace(/\r\n?/g, "\n").replace(/\t/g, " ");
	return parseFountain(clean).elements;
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
