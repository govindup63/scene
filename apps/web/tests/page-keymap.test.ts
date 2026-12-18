import { describe, expect, it } from "vitest";
import {
	currentElementType,
	ELEMENT_SHORTCUTS,
	setElementType,
} from "../src/features/page/keymap";
import {
	currentType,
	cursorIn,
	el,
	makeEditor,
	press,
	summary,
	type,
} from "./page-helpers";

describe("Enter", () => {
	it("moves from a scene heading to action, and from a character to dialogue", () => {
		const editor = makeEditor([el("scene_heading", "INT. KITCHEN - NIGHT")]);
		press(editor, "Enter");
		expect(currentType(editor)).toBe("action");
		type(editor, "Rain on the window.");
		press(editor, "Enter");
		expect(currentType(editor)).toBe("action");
		press(editor, "Tab");
		expect(currentType(editor)).toBe("character");
		type(editor, "ARJUN");
		press(editor, "Enter");
		expect(currentType(editor)).toBe("dialogue");
		type(editor, "Where is it?");
		press(editor, "Enter");
		expect(currentType(editor)).toBe("action");
		expect(summary(editor)).toEqual([
			"scene_heading:INT. KITCHEN - NIGHT",
			"action:Rain on the window.",
			"character:ARJUN",
			"dialogue:Where is it?",
			"action:",
		]);
	});

	it("turns an empty dialogue or character line into action instead of adding a line", () => {
		const editor = makeEditor([el("character", "ARJUN"), el("dialogue", "")]);
		press(editor, "Enter");
		expect(summary(editor)).toEqual(["character:ARJUN", "action:"]);

		const second = makeEditor([el("action", "x"), el("character", "")]);
		press(second, "Enter");
		expect(summary(second)).toEqual(["action:x", "action:"]);
	});

	it("goes from a transition to a scene heading", () => {
		const editor = makeEditor([el("transition", "CUT TO:")]);
		press(editor, "Enter");
		expect(currentType(editor)).toBe("sceneHeading");
	});

	it("splits a line in the middle and keeps its type", () => {
		const editor = makeEditor([el("dialogue", "Hello there")]);
		cursorIn(editor, 0, 5);
		press(editor, "Enter");
		expect(summary(editor)).toEqual(["dialogue:Hello", "dialogue: there"]);
	});

	it("pushes a line down when the cursor is at its start", () => {
		const editor = makeEditor([el("scene_heading", "INT. HALL - DAY")]);
		cursorIn(editor, 0, 0);
		press(editor, "Enter");
		expect(summary(editor)).toEqual([
			"scene_heading:",
			"scene_heading:INT. HALL - DAY",
		]);
		expect(currentType(editor)).toBe("sceneHeading");
		expect(editor.state.selection.$from.parentOffset).toBe(0);
		expect(editor.state.selection.$from.index(0)).toBe(1);
	});
});

describe("Tab and Shift-Tab", () => {
	it("cycles with Tab and reverses with Shift-Tab", () => {
		const editor = makeEditor([el("action", "")]);
		press(editor, "Tab");
		expect(currentType(editor)).toBe("character");
		press(editor, "Tab");
		expect(currentType(editor)).toBe("transition");
		press(editor, "Tab", { shift: true });
		expect(currentType(editor)).toBe("character");
		press(editor, "Tab", { shift: true });
		expect(currentType(editor)).toBe("action");
	});

	it("goes between dialogue and parenthetical and strips typed parentheses", () => {
		const editor = makeEditor([
			el("character", "ARJUN"),
			el("dialogue", "(quietly)"),
		]);
		// Detection would already have done this while typing; Tab must also strip them.
		press(editor, "Tab");
		expect(summary(editor)).toEqual([
			"character:ARJUN",
			"parenthetical:quietly",
		]);
		press(editor, "Tab");
		expect(currentType(editor)).toBe("dialogue");
	});

	it("does not leave Tab to the browser", () => {
		const editor = makeEditor([el("action", "")]);
		expect(press(editor, "Tab")).toBe(true);
	});
});

describe("direct element shortcuts", () => {
	it("sets each element with Mod-1 to Mod-7 in the order of the picker", () => {
		expect(ELEMENT_SHORTCUTS.map((s) => s.type)).toEqual([
			"scene_heading",
			"action",
			"character",
			"dialogue",
			"parenthetical",
			"transition",
			"shot",
		]);
		const editor = makeEditor([el("action", "close on the key")]);
		press(editor, "3", { mod: true });
		expect(currentType(editor)).toBe("character");
		press(editor, "7", { mod: true });
		expect(currentType(editor)).toBe("shot");
		press(editor, "1", { mod: true });
		expect(currentType(editor)).toBe("sceneHeading");
		expect(currentElementType(editor.state)).toBe("scene_heading");
	});

	it("does not offer shots in stage plays", () => {
		const editor = makeEditor([el("action", "x")], { format: "stage" });
		press(editor, "7", { mod: true });
		expect(currentType(editor)).toBe("action");
		expect(setElementType(editor, "shot")).toBe(false);
	});
});

describe("marks", () => {
	it("toggles bold, italic, and underline", () => {
		const editor = makeEditor([el("action", "")]);
		press(editor, "b", { mod: true });
		press(editor, "i", { mod: true });
		press(editor, "u", { mod: true });
		type(editor, "hey");
		expect(editor.getJSON().content?.[0]?.content?.[0]?.marks).toEqual([
			{ type: "bold" },
			{ type: "italic" },
			{ type: "underline" },
		]);
	});
});

describe("auto-detection while typing", () => {
	it("turns an action line into a scene heading as INT. is typed", () => {
		const editor = makeEditor([el("action", "")]);
		type(editor, "int. kitchen - night");
		expect(currentType(editor)).toBe("sceneHeading");
		press(editor, "Enter");
		expect(currentType(editor)).toBe("action");
	});

	it("turns a capitals line ending in TO: into a transition", () => {
		const editor = makeEditor([el("action", "x"), el("action", "")]);
		type(editor, "CUT TO:");
		expect(summary(editor)).toEqual(["action:x", "transition:CUT TO:"]);
	});

	it("turns (text) after a character into a parenthetical without the parentheses", () => {
		const editor = makeEditor([el("character", "ARJUN"), el("dialogue", "")]);
		type(editor, "(quietly)");
		expect(summary(editor)).toEqual([
			"character:ARJUN",
			"parenthetical:quietly",
		]);
		press(editor, "Enter");
		expect(currentType(editor)).toBe("dialogue");
	});

	it("drops parentheses typed at the edges of a parenthetical", () => {
		const editor = makeEditor([el("character", "A"), el("parenthetical", "")]);
		type(editor, "(beat)");
		expect(summary(editor)).toEqual(["character:A", "parenthetical:beat"]);
	});

	it("respects an element the writer chose by hand", () => {
		const editor = makeEditor([el("action", "")]);
		type(editor, "int. ");
		expect(currentType(editor)).toBe("sceneHeading");
		press(editor, "Tab", { shift: true });
		press(editor, "Tab", { shift: true });
		press(editor, "2", { mod: true });
		expect(currentType(editor)).toBe("action");
		type(editor, "erior shots");
		expect(currentType(editor)).toBe("action");
	});
});
