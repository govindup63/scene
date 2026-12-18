import type { Editor } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { pastedElements } from "../src/features/page/paste";
import { cursorIn, el, makeEditor, summary } from "./page-helpers";

function paste(editor: Editor, data: Record<string, string>) {
	const event = new Event("paste", { cancelable: true }) as ClipboardEvent;
	Object.defineProperty(event, "clipboardData", {
		value: { getData: (kind: string) => data[kind] ?? "" },
	});
	editor.view.someProp("handlePaste", (handler) =>
		handler(editor.view, event, editor.state.doc.slice(0, 0)),
	);
}

describe("pastedElements", () => {
	it("recognises script elements in plain text", () => {
		expect(
			pastedElements(
				"INT. KITCHEN - NIGHT\n\nRain.\n\nARJUN\n(quietly)\nWhere is it?\n\nCUT TO:",
			).map((e) => e.type),
		).toEqual([
			"scene_heading",
			"action",
			"character",
			"parenthetical",
			"dialogue",
			"transition",
		]);
	});

	it("normalises Windows line endings and tabs", () => {
		expect(pastedElements("INT. A - DAY\r\n\r\nText\twith tab")).toEqual([
			el("scene_heading", "INT. A - DAY"),
			el("action", "Text with tab"),
		]);
	});
});

describe("paste into the editor", () => {
	it("turns pasted script text into elements in an empty line", () => {
		const editor = makeEditor([el("action", "")]);
		paste(editor, {
			"text/plain": "INT. KITCHEN - NIGHT\n\nARJUN\nWhere is it?",
		});
		expect(summary(editor)).toEqual([
			"scene_heading:INT. KITCHEN - NIGHT",
			"character:ARJUN",
			"dialogue:Where is it?",
		]);
	});

	it("drops foreign formatting from rich text and keeps the text", () => {
		const editor = makeEditor([el("action", "")]);
		paste(editor, {
			"text/html":
				'<p style="font-family: Arial; color: red"><b>EXT. ROOF - DAY</b></p><p><span style="font-size: 20px">Wind.</span></p>',
			"text/plain": "EXT. ROOF - DAY\n\nWind.",
		});
		expect(summary(editor)).toEqual([
			"scene_heading:EXT. ROOF - DAY",
			"action:Wind.",
		]);
		expect(JSON.stringify(editor.getJSON())).not.toContain("marks");
	});

	it("inserts a single line of text inline", () => {
		const editor = makeEditor([el("dialogue", "Hello there")]);
		cursorIn(editor, 0, 5);
		paste(editor, { "text/plain": " my" });
		expect(summary(editor)).toEqual(["dialogue:Hello my there"]);
	});

	it("places pasted elements after the text before the cursor", () => {
		const editor = makeEditor([el("action", "Before.")]);
		paste(editor, { "text/plain": "INT. HALL - DAY\n\nAfter." });
		expect(summary(editor)).toEqual([
			"action:Before.",
			"scene_heading:INT. HALL - DAY",
			"action:After.",
		]);
	});
});
