import { READER_NOTES_MAP } from "@scene/shared";
import type { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import type * as Y from "yjs";
import { setElementType } from "../src/features/page/keymap";
import { resolveAnchor } from "../src/features/reader/ask/references";
import { healNotes, readNotes } from "../src/features/reader/notes/notes";
import {
	addNote,
	anchorAt,
	boundEditor,
	scriptDoc,
} from "./reader-notes-helpers";

const editors: Editor[] = [];
afterEach(() => {
	for (const editor of editors.splice(0)) {
		editor.view.dom.remove();
		editor.destroy();
	}
});

// The position just inside the element at `index`.
function insideLine(editor: Editor, index: number): number {
	let pos = 1;
	for (let i = 0; i < index; i++) pos += editor.state.doc.child(i).nodeSize;
	return pos;
}

// Changes the element type of the line at `index` the way the element picker and Tab do.
function retype(doc: Y.Doc, index: number, type: "action" | "dialogue") {
	const editor = boundEditor(doc, []);
	editors.push(editor);
	editor.commands.setTextSelection(insideLine(editor, index));
	expect(setElementType(editor, type)).toBe(true);
	return editor;
}

describe("a line whose element type changes", () => {
	it("is a new element in the document, so its old anchor no longer resolves on its own", () => {
		const doc = scriptDoc();
		const anchor = anchorAt(doc, 4);
		retype(doc, 4, "action");
		const element = doc.getXmlFragment("content").get(4) as Y.XmlElement;
		expect(element.nodeName).toBe("action");
		expect(resolveAnchor(doc, anchor)).toBeNull();
	});

	it("keeps a reference on its line when the reference knows the line's text", () => {
		const doc = scriptDoc();
		const anchor = anchorAt(doc, 4);
		retype(doc, 4, "action");
		expect(resolveAnchor(doc, anchor, "The key is gone.")).toBe(4);
		expect(resolveAnchor(doc, anchor, "Some other line.")).toBeNull();
	});

	it("keeps a note on its line, not detached", () => {
		const doc = scriptDoc();
		addNote(doc, 4);
		retype(doc, 4, "action");
		const [note] = readNotes(doc);
		expect(note).toMatchObject({ index: 4, scene: 1 });
	});

	it("moves the note's anchor to the new element, so later edits to the line keep it", () => {
		const doc = scriptDoc();
		const id = addNote(doc, 4);
		const editor = retype(doc, 4, "action");
		expect(healNotes(doc)).toBe(1);
		const note = doc.getMap<Y.Map<unknown>>(READER_NOTES_MAP).get(id);
		expect(resolveAnchor(doc, note?.get("anchor") as never)).toBe(4);
		editor.commands.insertContentAt(insideLine(editor, 4), "Look. ");
		expect(readNotes(doc)[0]).toMatchObject({ index: 4 });
		// Nothing more to move.
		expect(healNotes(doc)).toBe(0);
	});

	it("still leaves a deleted line's note detached", () => {
		const doc = scriptDoc();
		addNote(doc, 4);
		doc.getXmlFragment("content").delete(4, 1);
		expect(readNotes(doc)[0]?.index).toBeNull();
		expect(healNotes(doc)).toBe(0);
	});
});
