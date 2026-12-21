import type { ReaderAnchor } from "@scene/shared";
import { Editor } from "@tiptap/core";
import { Collaboration } from "@tiptap/extension-collaboration";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { scriptSchemaExtensions } from "../src/features/page/schema";
import {
	citeLine,
	ReaderCite,
	resolveAnchor,
} from "../src/features/reader/ask/references";

// The server anchors a reference at the start of an element in the script's `content`
// fragment (contracts/reader.md), so the tests make anchors the same way.
function anchorAt(doc: Y.Doc, index: number): ReaderAnchor {
	const fragment = doc.getXmlFragment("content");
	return Y.relativePositionToJSON(
		Y.createRelativePositionFromTypeIndex(fragment, index),
	) as ReaderAnchor;
}

function line(type: string, text: string): Y.XmlElement {
	const element = new Y.XmlElement(type);
	element.insert(0, [new Y.XmlText(text)]);
	return element;
}

function script(): Y.Doc {
	const doc = new Y.Doc();
	doc
		.getXmlFragment("content")
		.insert(0, [
			line("sceneHeading", "INT. KITCHEN - NIGHT"),
			line("action", "Meera opens the drawer."),
			line("character", "MEERA"),
			line("dialogue", "The key is gone."),
		]);
	return doc;
}

const editors: Editor[] = [];
afterEach(() => {
	for (const editor of editors.splice(0)) editor.destroy();
	vi.useRealTimers();
});

describe("resolveAnchor", () => {
	it("finds the element an anchor points at", () => {
		const doc = script();
		expect(resolveAnchor(doc, anchorAt(doc, 3))).toBe(3);
	});

	it("stays with its line when lines are added and removed above it", () => {
		const doc = script();
		const anchor = anchorAt(doc, 3);
		const content = doc.getXmlFragment("content");
		content.delete(1, 1);
		content.insert(0, [line("action", "Rain."), line("action", "Thunder.")]);
		expect(resolveAnchor(doc, anchor)).toBe(4);
	});

	it("says the line is gone once it has been deleted", () => {
		const doc = script();
		const anchor = anchorAt(doc, 1);
		doc.getXmlFragment("content").delete(1, 1);
		expect(resolveAnchor(doc, anchor)).toBeNull();
	});

	it("says the line is gone for an anchor from another document", () => {
		const doc = script();
		const other = script();
		expect(resolveAnchor(doc, anchorAt(other, 1))).toBeNull();
		expect(resolveAnchor(doc, {})).toBeNull();
	});

	it("finds the line again after another person's edits arrive", () => {
		const server = script();
		const doc = new Y.Doc();
		Y.applyUpdate(doc, Y.encodeStateAsUpdate(server));
		const anchor = anchorAt(server, 2);
		server
			.getXmlFragment("content")
			.insert(0, [line("sceneHeading", "EXT. ROAD - DAY")]);
		Y.applyUpdate(doc, Y.encodeStateAsUpdate(server));
		expect(resolveAnchor(doc, anchor)).toBe(3);
	});
});

describe("citeLine", () => {
	function editorOn(doc: Y.Doc) {
		const editor = new Editor({
			extensions: [
				...scriptSchemaExtensions,
				Collaboration.configure({ document: doc, field: "content" }),
				ReaderCite,
			],
		});
		editors.push(editor);
		return editor;
	}

	function scriptDoc(): Y.Doc {
		// Lines written through an editor, so the Yjs elements are the ones the Page makes.
		const doc = new Y.Doc();
		const writer = editorOn(doc);
		writer.commands.setContent({
			type: "doc",
			content: [
				{
					type: "sceneHeading",
					content: [{ type: "text", text: "INT. KITCHEN - NIGHT" }],
				},
				{
					type: "action",
					content: [{ type: "text", text: "Meera opens the drawer." }],
				},
				{ type: "character", content: [{ type: "text", text: "MEERA" }] },
				{
					type: "dialogue",
					content: [{ type: "text", text: "The key is gone." }],
				},
			],
		});
		return doc;
	}

	it("puts the cursor at the start of the cited line and marks it for 1.2 seconds", () => {
		vi.useFakeTimers();
		const doc = scriptDoc();
		const editor = editorOn(doc);
		expect(editor.state.doc.childCount).toBe(4);
		expect(citeLine(editor, doc, anchorAt(doc, 3))).toBe(true);
		const { $from } = editor.state.selection;
		expect($from.index(0)).toBe(3);
		expect($from.parentOffset).toBe(0);
		const marked = editor.view.dom.querySelectorAll(".reader-cited");
		expect([...marked].map((node) => node.textContent)).toEqual([
			"The key is gone.",
		]);
		vi.advanceTimersByTime(1199);
		expect(editor.view.dom.querySelector(".reader-cited")).not.toBeNull();
		vi.advanceTimersByTime(1);
		expect(editor.view.dom.querySelector(".reader-cited")).toBeNull();
	});

	it("keeps the mark on its line while someone types above it", () => {
		const doc = scriptDoc();
		const editor = editorOn(doc);
		citeLine(editor, doc, anchorAt(doc, 2));
		editor.commands.insertContentAt(1, "Late. ");
		expect(editor.view.dom.querySelector(".reader-cited")?.textContent).toBe(
			"MEERA",
		);
	});

	it("does nothing and reports false when the line is gone", () => {
		const doc = scriptDoc();
		const editor = editorOn(doc);
		const anchor = anchorAt(doc, 1);
		editor.commands.deleteRange({
			from: editor.state.doc.child(0).nodeSize,
			to:
				editor.state.doc.child(0).nodeSize + editor.state.doc.child(1).nodeSize,
		});
		expect(editor.state.doc.childCount).toBe(3);
		expect(resolveAnchor(doc, anchor)).toBeNull();
		expect(citeLine(editor, doc, anchor)).toBe(false);
		expect(editor.view.dom.querySelector(".reader-cited")).toBeNull();
	});
});
