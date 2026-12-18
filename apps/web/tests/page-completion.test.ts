import { describe, expect, it } from "vitest";
import {
	completionItems,
	completionQuery,
	completionState,
	setExtraCharacterNames,
} from "../src/features/page/completion";
import { el, makeEditor, press, summary, type } from "./page-helpers";

describe("completionQuery", () => {
	it("asks for character names on a character line with text", () => {
		expect(completionQuery("character", "ar")).toEqual({
			kind: "character",
			query: "AR",
			from: 0,
		});
		expect(completionQuery("character", "")).toBeNull();
		expect(completionQuery("dialogue", "ar")).toBeNull();
	});

	it("asks for locations after the INT./EXT. prefix of a scene heading", () => {
		expect(completionQuery("scene_heading", "INT. ki")).toEqual({
			kind: "location",
			query: "KI",
			from: 5,
		});
		expect(completionQuery("scene_heading", "int./ext. Ve")).toEqual({
			kind: "location",
			query: "VE",
			from: 10,
		});
		expect(completionQuery("scene_heading", "INT. ")).toBeNull();
		expect(completionQuery("scene_heading", "INT. KITCHEN - NI")).toBeNull();
		expect(completionQuery("scene_heading", "KITCHEN")).toBeNull();
	});
});

describe("completionItems", () => {
	const script = [
		el("scene_heading", "INT. KITCHEN - NIGHT"),
		el("character", "Arjun"),
		el("dialogue", "Hi."),
		el("character", "ARUNA (V.O.)"),
		el("scene_heading", "EXT. KITE MARKET - DAY"),
		el("character", "ARJUN (CONT'D)"),
	];

	it("offers normalised names already used in the script, plus extra names", () => {
		expect(
			completionItems({ kind: "character", query: "AR", from: 0 }, script, [
				"Arvind",
				"ARJUN",
			]),
		).toEqual(["ARJUN", "ARUNA", "ARVIND"]);
	});

	it("leaves out an exact match", () => {
		expect(
			completionItems(
				{ kind: "character", query: "ARJUN", from: 0 },
				script,
				[],
			),
		).toEqual([]);
	});

	it("offers locations from scene headings", () => {
		expect(
			completionItems({ kind: "location", query: "KI", from: 5 }, script, []),
		).toEqual(["KITCHEN", "KITE MARKET"]);
	});
});

describe("completion popup in the editor", () => {
	it("offers ARJUN after AR on a character cue and accepts with Enter", () => {
		const editor = makeEditor([
			el("character", "ARJUN"),
			el("dialogue", "Hi."),
			el("character", ""),
		]);
		type(editor, "AR");
		expect(completionState(editor.state)?.items).toEqual(["ARJUN"]);
		press(editor, "Enter");
		expect(summary(editor).at(-1)).toBe("character:ARJUN");
		expect(completionState(editor.state)).toBeNull();
		press(editor, "Enter");
		expect(summary(editor).at(-1)).toBe("dialogue:");
	});

	it("moves through items with the arrow keys and accepts with Tab", () => {
		const editor = makeEditor([
			el("character", "ARJUN"),
			el("character", "ARUNA"),
			el("character", ""),
		]);
		type(editor, "a");
		expect(completionState(editor.state)?.items).toEqual(["ARJUN", "ARUNA"]);
		press(editor, "ArrowDown");
		expect(completionState(editor.state)?.index).toBe(1);
		press(editor, "ArrowDown");
		expect(completionState(editor.state)?.index).toBe(0);
		press(editor, "ArrowUp");
		expect(completionState(editor.state)?.index).toBe(1);
		press(editor, "Tab");
		expect(summary(editor).at(-1)).toBe("character:ARUNA");
	});

	it("dismisses with Escape until the text changes", () => {
		const editor = makeEditor([el("character", "ARJUN"), el("character", "")]);
		type(editor, "A");
		expect(completionState(editor.state)).not.toBeNull();
		press(editor, "Escape");
		expect(completionState(editor.state)).toBeNull();
		press(editor, "Enter");
		expect(summary(editor)).toEqual([
			"character:ARJUN",
			"character:A",
			"dialogue:",
		]);
	});

	it("completes a scene heading location", () => {
		const editor = makeEditor([
			el("scene_heading", "INT. KITCHEN - NIGHT"),
			el("action", "x"),
			el("scene_heading", ""),
		]);
		type(editor, "EXT. kit");
		expect(completionState(editor.state)?.items).toEqual(["KITCHEN"]);
		press(editor, "Enter");
		expect(summary(editor).at(-1)).toBe("scene_heading:EXT. KITCHEN");
	});

	it("includes extra character names set from outside", () => {
		const editor = makeEditor([el("character", "")]);
		setExtraCharacterNames(editor, ["Meera"]);
		type(editor, "M");
		expect(completionState(editor.state)?.items).toEqual(["MEERA"]);
	});
});
