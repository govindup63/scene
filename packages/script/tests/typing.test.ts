import { describe, expect, it } from "vitest";
import {
	detectElementType,
	type ElementType,
	nextElementType,
	normalizeCharacterName,
} from "../src";

describe("detectElementType", () => {
	it.each([
		"INT. KITCHEN - NIGHT",
		"EXT. FIELD",
		"INT./EXT. CAR - DAY",
		"I/E. TRUCK",
		"EST. CITY",
		"int. kitchen",
		"ext.",
	])("reads %s as a scene heading", (text) => {
		expect(detectElementType(text, null)).toBe("scene_heading");
		expect(detectElementType(text, "action")).toBe("scene_heading");
	});

	it("does not read words that only start like a heading", () => {
		expect(detectElementType("EXTRA large coffee", "action")).toBeNull();
		expect(detectElementType("Interior design", null)).toBeNull();
	});

	it("reads capitals ending in TO: as a transition", () => {
		expect(detectElementType("CUT TO:", "action")).toBe("transition");
		expect(detectElementType("SMASH CUT TO:", null)).toBe("transition");
		expect(detectElementType("Cut to:", "action")).toBeNull();
		expect(detectElementType("CUT TO", "action")).toBeNull();
	});

	it("reads a parenthesised line after a cue or dialogue as a parenthetical", () => {
		expect(detectElementType("(beat)", "character")).toBe("parenthetical");
		expect(detectElementType("(beat)", "dialogue")).toBe("parenthetical");
		expect(detectElementType("(beat)", "action")).toBeNull();
		expect(detectElementType("(beat)", null)).toBeNull();
		expect(detectElementType("(beat", "character")).toBeNull();
	});

	it("returns null when there is nothing to infer", () => {
		expect(detectElementType("", null)).toBeNull();
		expect(detectElementType("She walks in.", "action")).toBeNull();
	});
});

describe("nextElementType", () => {
	const enter: [ElementType, ElementType][] = [
		["scene_heading", "action"],
		["action", "action"],
		["character", "dialogue"],
		["parenthetical", "dialogue"],
		["dialogue", "action"],
		["transition", "scene_heading"],
		["shot", "action"],
	];
	it.each(enter)("Enter on %s gives %s", (current, expected) => {
		expect(nextElementType(current, "enter", false)).toBe(expected);
	});

	it("turns an empty dialogue or character line into action on Enter", () => {
		expect(nextElementType("dialogue", "enter", true)).toBe("action");
		expect(nextElementType("character", "enter", true)).toBe("action");
	});

	const tab: [ElementType, ElementType][] = [
		["action", "character"],
		["character", "transition"],
		["dialogue", "parenthetical"],
		["parenthetical", "dialogue"],
		["scene_heading", "action"],
		["transition", "scene_heading"],
		["shot", "action"],
	];
	it.each(tab)("Tab on %s gives %s", (current, expected) => {
		expect(nextElementType(current, "tab", false)).toBe(expected);
		expect(nextElementType(current, "tab", true)).toBe(expected);
	});

	it("Shift-Tab reverses Tab", () => {
		for (const [from, to] of tab) {
			if (from === "shot") continue;
			expect(nextElementType(to, "shift-tab", false)).toBe(from);
		}
		expect(nextElementType("shot", "shift-tab", false)).toBe("action");
	});
});

describe("normalizeCharacterName", () => {
	it.each([
		["arjun (V.O.)", "ARJUN"],
		["ARJUN", "ARJUN"],
		["  Arjun  ", "ARJUN"],
		["ARJUN (CONT'D)", "ARJUN"],
		["STEEL ^", "STEEL"],
		["MARY ANN (O.S.) (CONT'D)", "MARY ANN"],
		["dr.  rao", "DR. RAO"],
		["@McCLANE", "MCCLANE"],
	])("%s becomes %s", (cue, expected) => {
		expect(normalizeCharacterName(cue)).toBe(expected);
	});
});
