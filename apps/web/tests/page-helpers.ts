import {
	elementsToPm,
	type FormatId,
	pmToElements,
	type ScriptElement,
} from "@scene/script";
import { Editor, type Extensions } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { afterEach } from "vitest";
import { ScriptCompletion } from "../src/features/page/completion";
import { ScriptKeymap } from "../src/features/page/keymap";
import { ScriptPaste } from "../src/features/page/paste";
import { scriptSchemaExtensions } from "../src/features/page/schema";

const editors: Editor[] = [];

afterEach(() => {
	for (const editor of editors.splice(0)) editor.destroy();
});

export function el(type: ScriptElement["type"], text: string): ScriptElement {
	return { type, content: text === "" ? [] : [{ text }] };
}

export function makeEditor(
	elements: ScriptElement[] = [],
	{
		format = "film",
		extra = [],
	}: { format?: FormatId; extra?: Extensions } = {},
): Editor {
	const editor = new Editor({
		extensions: [
			...scriptSchemaExtensions,
			ScriptKeymap.configure({ format }),
			ScriptCompletion,
			ScriptPaste,
			...extra,
		],
		content: elementsToPm(elements),
	});
	editors.push(editor);
	cursorAtEnd(editor);
	return editor;
}

export function elements(editor: Editor): ScriptElement[] {
	return pmToElements(editor.getJSON() as Parameters<typeof pmToElements>[0]);
}

export function summary(editor: Editor): string[] {
	return elements(editor).map(
		(element) =>
			`${element.type}:${element.content.map((run) => run.text).join("")}`,
	);
}

export function cursorAtEnd(editor: Editor) {
	const { state } = editor.view;
	editor.view.dispatch(state.tr.setSelection(TextSelection.atEnd(state.doc)));
}

export function cursorIn(editor: Editor, blockIndex: number, offset = 0) {
	const { state } = editor.view;
	let pos = 0;
	for (let i = 0; i < blockIndex; i++) pos += state.doc.child(i).nodeSize;
	editor.view.dispatch(
		state.tr.setSelection(TextSelection.create(state.doc, pos + 1 + offset)),
	);
}

export function press(
	editor: Editor,
	key: string,
	modifiers: { shift?: boolean; mod?: boolean } = {},
): boolean {
	const event = new KeyboardEvent("keydown", {
		key,
		shiftKey: modifiers.shift ?? false,
		ctrlKey: modifiers.mod ?? false,
		bubbles: true,
		cancelable: true,
	});
	return (
		editor.view.someProp("handleKeyDown", (handler) =>
			handler(editor.view, event),
		) ?? false
	);
}

// Types each character the way the browser does: text input handlers first, then insertion.
export function type(editor: Editor, text: string) {
	for (const char of text) {
		const { view } = editor;
		const { from, to } = view.state.selection;
		const handled = view.someProp("handleTextInput", (handler) =>
			handler(view, from, to, char, () =>
				view.state.tr.insertText(char, from, to),
			),
		);
		if (!handled) view.dispatch(view.state.tr.insertText(char, from, to));
	}
}

export function currentType(editor: Editor): string {
	return editor.state.selection.$from.parent.type.name;
}
