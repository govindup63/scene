import { describe, expect, it } from "vitest";
import {
	elementsToPm,
	type PmDoc,
	pmToElements,
	type ScriptElement,
} from "../src";

const elements: ScriptElement[] = [
	{ type: "scene_heading", content: [{ text: "INT. KITCHEN - NIGHT" }] },
	{
		type: "action",
		content: [
			{ text: "A " },
			{ text: "loud", bold: true, italic: true },
			{ text: " bang.", underline: true },
		],
	},
	{ type: "character", content: [{ text: "SAM" }] },
	{ type: "parenthetical", content: [{ text: "whispering" }] },
	{ type: "dialogue", content: [{ text: "Hello?" }] },
	{ type: "transition", content: [{ text: "CUT TO:" }] },
	{ type: "shot", content: [{ text: "ANGLE ON THE DOOR" }] },
	{ type: "action", content: [] },
];

const doc: PmDoc = {
	type: "doc",
	content: [
		{
			type: "sceneHeading",
			content: [{ type: "text", text: "INT. KITCHEN - NIGHT" }],
		},
		{
			type: "action",
			content: [
				{ type: "text", text: "A " },
				{
					type: "text",
					text: "loud",
					marks: [{ type: "bold" }, { type: "italic" }],
				},
				{ type: "text", text: " bang.", marks: [{ type: "underline" }] },
			],
		},
		{ type: "character", content: [{ type: "text", text: "SAM" }] },
		{ type: "parenthetical", content: [{ type: "text", text: "whispering" }] },
		{ type: "dialogue", content: [{ type: "text", text: "Hello?" }] },
		{ type: "transition", content: [{ type: "text", text: "CUT TO:" }] },
		{ type: "shot", content: [{ type: "text", text: "ANGLE ON THE DOOR" }] },
		{ type: "action" },
	],
};

describe("elementsToPm", () => {
	it("builds a doc with one block per element", () => {
		expect(elementsToPm(elements)).toEqual(doc);
	});

	it("gives an empty script a single empty action block", () => {
		expect(elementsToPm([])).toEqual({
			type: "doc",
			content: [{ type: "action" }],
		});
	});
});

describe("pmToElements", () => {
	it("reads the doc back", () => {
		expect(pmToElements(doc)).toEqual(elements);
	});

	it("merges neighbouring text nodes with the same marks and ignores other marks", () => {
		expect(
			pmToElements({
				type: "doc",
				content: [
					{
						type: "action",
						content: [
							{ type: "text", text: "a", marks: [{ type: "italic" }] },
							{
								type: "text",
								text: "b",
								marks: [{ type: "italic" }, { type: "link" }],
							},
							{ type: "text", text: "" },
							{ type: "text", text: "c" },
						],
					},
				],
			}),
		).toEqual([
			{
				type: "action",
				content: [{ text: "ab", italic: true }, { text: "c" }],
			},
		]);
	});

	it("reads unknown block types as action", () => {
		expect(
			pmToElements({
				type: "doc",
				content: [
					{ type: "paragraph", content: [{ type: "text", text: "x" }] },
				],
			}),
		).toEqual([{ type: "action", content: [{ text: "x" }] }]);
	});

	it("handles a doc with no content", () => {
		expect(pmToElements({ type: "doc" })).toEqual([]);
	});
});
