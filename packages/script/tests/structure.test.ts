import { describe, expect, it } from "vitest";
import {
	type ElementType,
	listScenes,
	locations,
	type ScriptElement,
	sceneAt,
} from "../src";

function el(type: ElementType, text: string): ScriptElement {
	return { type, content: [{ text }] };
}

const elements: ScriptElement[] = [
	el("action", "FADE IN:"),
	el("scene_heading", "INT. KITCHEN - NIGHT"),
	el("character", "ARJUN"),
	el("dialogue", "Hello."),
	el("character", "nandini (V.O.)"),
	el("dialogue", "Hi."),
	el("character", "ARJUN (CONT'D)"),
	el("dialogue", "Bye."),
	{
		type: "scene_heading",
		content: [
			{ text: "EXT. " },
			{ text: "FIELD", bold: true },
			{ text: " - DAY" },
		],
	},
	el("action", "Grass."),
	el("scene_heading", "int. kitchen - day"),
	el("scene_heading", "INT. HOUSE - KITCHEN - LATER"),
	el("scene_heading", "THE MOON"),
];

describe("listScenes", () => {
	it("lists every scene heading in order", () => {
		expect(listScenes(elements)).toEqual([
			{ index: 0, elementIndex: 1, heading: "INT. KITCHEN - NIGHT" },
			{ index: 1, elementIndex: 8, heading: "EXT. FIELD - DAY" },
			{ index: 2, elementIndex: 10, heading: "int. kitchen - day" },
			{ index: 3, elementIndex: 11, heading: "INT. HOUSE - KITCHEN - LATER" },
			{ index: 4, elementIndex: 12, heading: "THE MOON" },
		]);
	});

	it("returns nothing for a script with no headings", () => {
		expect(listScenes([el("action", "x")])).toEqual([]);
	});
});

describe("sceneAt", () => {
	it("gives the scene range and its characters in order of appearance", () => {
		expect(sceneAt(elements, 5)).toEqual({
			start: 1,
			end: 8,
			characters: ["ARJUN", "NANDINI"],
		});
		expect(sceneAt(elements, 1)).toEqual(sceneAt(elements, 7));
	});

	it("treats elements before the first heading as their own range", () => {
		expect(sceneAt(elements, 0)).toEqual({ start: 0, end: 1, characters: [] });
	});

	it("runs the last scene to the end of the script", () => {
		expect(sceneAt(elements, 12)).toEqual({
			start: 12,
			end: 13,
			characters: [],
		});
		expect(sceneAt(elements, 9)).toEqual({ start: 8, end: 10, characters: [] });
	});
});

describe("locations", () => {
	it("returns unique locations without prefix or time of day", () => {
		expect(locations(elements)).toEqual([
			"KITCHEN",
			"FIELD",
			"HOUSE - KITCHEN",
			"THE MOON",
		]);
	});
});
