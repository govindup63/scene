import { elementsToPm } from "@scene/script";
import { Collaboration } from "@tiptap/extension-collaboration";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { renameInScript } from "../src/features/characters/rename";
import { el, makeEditor, summary } from "./page-helpers";

function scriptEditor() {
	const doc = new Y.Doc();
	const editor = makeEditor([], {
		extra: [Collaboration.configure({ document: doc, field: "content" })],
	});
	editor.commands.setContent(
		elementsToPm([
			el("scene_heading", "INT. KITCHEN - NIGHT"),
			el("character", "ARJUN"),
			el("dialogue", "Arjun is late."),
			el("character", "Arjun (V.O.)"),
			el("dialogue", "Still here."),
			el("character", "ARJUNA"),
			el("character", "@arjun ^"),
			el("character", "ARJUN (CONT'D)"),
			el("action", "ARJUN walks out."),
		]),
	);
	return { doc, editor };
}

describe("renameInScript", () => {
	it("rewrites every matching cue, keeps extensions, and leaves everything else alone", () => {
		const { doc, editor } = scriptEditor();
		const count = renameInScript(
			doc.getXmlFragment("content"),
			"Arjun",
			"Arjun Rao",
		);
		expect(count).toBe(4);
		expect(summary(editor)).toEqual([
			"scene_heading:INT. KITCHEN - NIGHT",
			"character:ARJUN RAO",
			"dialogue:Arjun is late.",
			"character:Arjun Rao (V.O.)",
			"dialogue:Still here.",
			"character:ARJUNA",
			"character:@Arjun Rao ^",
			"character:ARJUN RAO (CONT'D)",
			"action:ARJUN walks out.",
		]);
	});

	it("makes the whole change as one update", () => {
		const { doc } = scriptEditor();
		let updates = 0;
		doc.on("update", () => {
			updates++;
		});
		renameInScript(doc.getXmlFragment("content"), "ARJUN", "Dev");
		expect(updates).toBe(1);
	});

	it("keeps formatting on the rewritten name", () => {
		const { doc, editor } = scriptEditor();
		editor.commands.setContent({
			type: "doc",
			content: [
				{
					type: "character",
					content: [
						{ type: "text", text: "ARJUN", marks: [{ type: "bold" }] },
						{ type: "text", text: " (O.S.)" },
					],
				},
			],
		});
		renameInScript(doc.getXmlFragment("content"), "Arjun", "Dev");
		expect(editor.getJSON().content?.[0]?.content).toEqual([
			{ type: "text", text: "DEV", marks: [{ type: "bold" }] },
			{ type: "text", text: " (O.S.)" },
		]);
	});

	it("changes nothing when no cue matches", () => {
		const { doc, editor } = scriptEditor();
		const before = summary(editor);
		expect(renameInScript(doc.getXmlFragment("content"), "Meera", "Mira")).toBe(
			0,
		);
		expect(summary(editor)).toEqual(before);
	});
});
