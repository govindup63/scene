import { parseFountain } from "@scene/script";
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

// What a scene looks like on the clipboard after copying it out of a PDF of a script: one line per
// printed line, the PDF's indents as spaces, a page number, and a wrapped action line.
const FROM_PDF = [
	"                                                              2.",
	"     INT. KITCHEN - NIGHT",
	"",
	"     Rain hammers the window. Meera pulls open the drawer. The",
	"     brass key is gone.",
	"                         MEERA",
	"               Where did you put it? I looked",
	"               everywhere.",
	"                         ARJUN",
	"                    (not looking up)",
	"               Nowhere you would look.",
	"               Not tonight.",
	"     Meera slams the drawer.",
	"                                                     CUT TO:",
].join("\n");

// The same kind of scene copied from a word processor: one paragraph per line, no blank lines.
const FROM_WORD_PROCESSOR = [
	"EXT. HARBOUR - DAY",
	"Arjun walks along the wall, turning the key over.",
	"Gulls.",
	"MEERA",
	"Did you find it?",
	"ARJUN (V.O.)",
	"(quietly)",
	"I never lost it.",
	"She turns away. BANG!",
	"SMASH CUT TO:",
	"INT. BOAT - NIGHT",
].join("\r\n");

describe("pasted text without blank lines", () => {
	it("classifies a scene copied from a PDF line by line", () => {
		expect(
			pastedElements(FROM_PDF).map(
				(e) => `${e.type}:${e.content.map((run) => run.text).join("")}`,
			),
		).toEqual([
			"scene_heading:INT. KITCHEN - NIGHT",
			"action:Rain hammers the window. Meera pulls open the drawer. The brass key is gone.",
			"character:MEERA",
			"dialogue:Where did you put it? I looked everywhere.",
			"character:ARJUN",
			"parenthetical:(not looking up)",
			"dialogue:Nowhere you would look. Not tonight.",
			"action:Meera slams the drawer.",
			"transition:CUT TO:",
		]);
	});

	it("classifies a scene copied from a word processor line by line", () => {
		expect(
			pastedElements(FROM_WORD_PROCESSOR).map(
				(e) => `${e.type}:${e.content.map((run) => run.text).join("")}`,
			),
		).toEqual([
			"scene_heading:EXT. HARBOUR - DAY",
			"action:Arjun walks along the wall, turning the key over.",
			"action:Gulls.",
			"character:MEERA",
			"dialogue:Did you find it?",
			"character:ARJUN (V.O.)",
			"parenthetical:(quietly)",
			"dialogue:I never lost it.",
			"action:She turns away. BANG!",
			"transition:SMASH CUT TO:",
			"scene_heading:INT. BOAT - NIGHT",
		]);
	});

	it("keeps emphasis written with Fountain marks", () => {
		expect(pastedElements("ARJUN\nIt is *mine*.")).toEqual([
			el("character", "ARJUN"),
			{
				type: "dialogue",
				content: [
					{ text: "It is " },
					{ text: "mine", italic: true },
					{ text: "." },
				],
			},
		]);
	});

	it("still reads Fountain with blank lines as Fountain", () => {
		const fountain =
			"INT. KITCHEN - NIGHT\n\nRain.\nMore rain.\n\nARJUN\n(quietly)\nWhere is it?\n\n> THE END <";
		expect(pastedElements(fountain)).toEqual(parseFountain(fountain).elements);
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

	it("turns a scene from a word processor into elements", () => {
		const editor = makeEditor([el("action", "")]);
		paste(editor, { "text/plain": FROM_WORD_PROCESSOR });
		expect(summary(editor).slice(0, 5)).toEqual([
			"scene_heading:EXT. HARBOUR - DAY",
			"action:Arjun walks along the wall, turning the key over.",
			"action:Gulls.",
			"character:MEERA",
			"dialogue:Did you find it?",
		]);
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
