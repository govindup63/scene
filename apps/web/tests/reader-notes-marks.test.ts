import { serializeFountain } from "@scene/script";
import { waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import type * as Y from "yjs";
import { currentScript } from "../src/features/page/io";
import {
	ReaderNoteMarks,
	showNoteMarks,
} from "../src/features/reader/notes/marks";
import { setNoteStatus } from "../src/features/reader/notes/notes";
import {
	addNote,
	boundEditor,
	linkedDocs,
	scriptDoc,
} from "./reader-notes-helpers";

const editors: Editor[] = [];
afterEach(() => {
	for (const editor of editors.splice(0)) {
		editor.view.dom.remove();
		editor.destroy();
	}
});

function marked(doc: Y.Doc, show = true): Editor {
	const editor = boundEditor(doc, [
		ReaderNoteMarks.configure({ document: doc }),
	]);
	editors.push(editor);
	showNoteMarks(editor, show);
	return editor;
}

function marks(editor: Editor): HTMLElement[] {
	return [
		...editor.view.dom.querySelectorAll<HTMLElement>(".reader-note-mark"),
	];
}

// The text of the line each mark sits beside.
function markedLines(editor: Editor): string[] {
	return marks(editor).map((mark) => mark.closest("p")?.textContent ?? "");
}

describe("pencil strokes in the margin", () => {
	it("draws one beside the line of each open note, as a named control", async () => {
		const doc = scriptDoc();
		const editor = marked(doc);
		const id = addNote(doc, 4, { kind: "character", text: "Not her voice." });
		await waitFor(() =>
			expect(markedLines(editor)).toEqual(["The key is gone."]),
		);
		const [mark] = marks(editor);
		expect(mark?.tagName).toBe("BUTTON");
		expect(mark?.getAttribute("contenteditable")).toBe("false");
		expect(mark?.getAttribute("aria-label")).toBe(
			"Reader note, Character: Not her voice.",
		);
		expect(mark?.dataset.readerNote).toBe(id);
		expect(mark?.tabIndex).toBe(0);
	});

	it("shares one stroke, with a count, between notes on the same line", async () => {
		const doc = scriptDoc();
		const editor = marked(doc);
		addNote(doc, 4, { kind: "character", text: "Not her voice." });
		addNote(doc, 4, { kind: "continuity", text: "She saw the key." });
		await waitFor(() => expect(marks(editor)).toHaveLength(1));
		const [mark] = marks(editor);
		expect(mark?.dataset.count).toBe("2");
		expect(mark?.getAttribute("aria-label")).toBe(
			"2 Reader notes. Character: Not her voice. Continuity: She saw the key.",
		);
	});

	it("takes the stroke away when a note is resolved or dismissed, or its line is gone", async () => {
		const doc = scriptDoc();
		const editor = marked(doc);
		const resolved = addNote(doc, 2);
		const dismissed = addNote(doc, 4);
		addNote(doc, 6);
		await waitFor(() => expect(marks(editor)).toHaveLength(3));
		setNoteStatus(doc, resolved, "resolved");
		setNoteStatus(doc, dismissed, "dismissed");
		await waitFor(() => expect(markedLines(editor)).toEqual(["Ravi runs."]));
		doc.getXmlFragment("content").delete(6, 1);
		await waitFor(() => expect(marks(editor)).toHaveLength(0));
	});

	it("follows its line when the writer adds lines above it", async () => {
		const doc = scriptDoc();
		const editor = marked(doc);
		addNote(doc, 4);
		await waitFor(() =>
			expect(markedLines(editor)).toEqual(["The key is gone."]),
		);
		editor
			.chain()
			.insertContentAt(0, [
				{ type: "action", content: [{ type: "text", text: "Thunder." }] },
				{ type: "action", content: [{ type: "text", text: "Wind." }] },
			])
			.run();
		expect(markedLines(editor)).toEqual(["The key is gone."]);
		await waitFor(() =>
			expect(editor.view.dom.querySelectorAll("p")[6]?.textContent).toBe(
				"The key is gone.",
			),
		);
		expect(markedLines(editor)).toEqual(["The key is gone."]);
	});

	it("stays beside its line when all of the line's text is replaced", async () => {
		const doc = scriptDoc();
		const editor = marked(doc);
		addNote(doc, 4);
		await waitFor(() => expect(marks(editor)).toHaveLength(1));
		let start = 0;
		for (let i = 0; i < 4; i++) start += editor.state.doc.child(i).nodeSize;
		const line = editor.state.doc.child(4);
		// As accepting a suggestion for the whole line does: the line is replaced by a new one.
		editor.view.dispatch(
			editor.state.tr.replaceWith(
				start,
				start + line.nodeSize,
				line.type.create(null, editor.schema.text("Someone took it.")),
			),
		);
		await waitFor(() =>
			expect(markedLines(editor)).toEqual(["Someone took it."]),
		);
	});

	it("is never part of the document or the Fountain export", async () => {
		const doc = scriptDoc();
		const editor = marked(doc);
		const before = editor.getJSON();
		addNote(doc, 4, { text: "PENCIL-ONLY" });
		await waitFor(() => expect(marks(editor)).toHaveLength(1));
		expect(editor.getJSON()).toEqual(before);
		const fountain = serializeFountain(currentScript(editor, doc));
		expect(fountain).not.toContain("PENCIL-ONLY");
		expect(fountain).not.toContain("Reader");
		expect(doc.getXmlFragment("content").toString()).not.toContain(
			"reader-note",
		);
	});

	it("shows nothing until the Reader is on for the project", async () => {
		const doc = scriptDoc();
		const editor = marked(doc, false);
		addNote(doc, 4);
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(marks(editor)).toHaveLength(0);
		showNoteMarks(editor, true);
		await waitFor(() => expect(marks(editor)).toHaveLength(1));
	});

	it("shows a second person the same notes, and their status changes", async () => {
		const [mine, theirs] = linkedDocs();
		const editor = marked(mine);
		const other = marked(theirs);
		const id = addNote(theirs, 4);
		await waitFor(() =>
			expect(markedLines(editor)).toEqual(["The key is gone."]),
		);
		await waitFor(() =>
			expect(markedLines(other)).toEqual(["The key is gone."]),
		);
		setNoteStatus(theirs, id, "resolved");
		await waitFor(() => expect(marks(editor)).toHaveLength(0));
	});
});
