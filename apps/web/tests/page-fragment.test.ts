import type { PmDoc } from "@scene/script";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { fragmentToPm, replaceFragment } from "../src/features/page/fragment";

const SCRIPT: PmDoc = {
	type: "doc",
	content: [
		{
			type: "sceneHeading",
			content: [{ type: "text", text: "INT. KITCHEN - NIGHT" }],
		},
		{
			type: "action",
			content: [
				{ type: "text", text: "The kettle " },
				{
					type: "text",
					text: "boils",
					marks: [{ type: "bold" }, { type: "italic" }],
				},
				{ type: "text", text: "." },
			],
		},
		{ type: "action" },
	],
};

function fragmentOf(doc: PmDoc) {
	const ydoc = new Y.Doc();
	const fragment = ydoc.getXmlFragment("content");
	replaceFragment(fragment, doc);
	return fragment;
}

describe("the script fragment, read without an editor", () => {
	it("round-trips blocks, text, and marks", () => {
		expect(fragmentToPm(fragmentOf(SCRIPT))).toEqual(SCRIPT);
	});

	it("stores marks the way the editor's sync does: one attribute per mark", () => {
		const fragment = fragmentOf(SCRIPT);
		const action = fragment.get(1) as Y.XmlElement;
		expect(action.nodeName).toBe("action");
		const text = action.get(0) as Y.XmlText;
		expect(text.toDelta()).toEqual([
			{ insert: "The kettle " },
			{ insert: "boils", attributes: { bold: {}, italic: {} } },
			{ insert: "." },
		]);
	});

	it("reads mark names the sync has given a hash suffix", () => {
		const ydoc = new Y.Doc();
		const fragment = ydoc.getXmlFragment("content");
		const block = new Y.XmlElement("action");
		const text = new Y.XmlText();
		text.insert(0, "Hi", { "underline--AbCd1234": {} });
		block.insert(0, [text]);
		fragment.insert(0, [block]);
		expect(fragmentToPm(fragment)).toEqual({
			type: "doc",
			content: [
				{
					type: "action",
					content: [
						{ type: "text", text: "Hi", marks: [{ type: "underline" }] },
					],
				},
			],
		});
	});

	it("replaces everything in one transaction", () => {
		const fragment = fragmentOf(SCRIPT);
		let transactions = 0;
		fragment.doc?.on("afterTransaction", () => transactions++);
		replaceFragment(fragment, {
			type: "doc",
			content: [{ type: "transition" }],
		});
		expect(transactions).toBe(1);
		expect(fragmentToPm(fragment)).toEqual({
			type: "doc",
			content: [{ type: "transition" }],
		});
	});
});
