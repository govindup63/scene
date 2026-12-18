import { describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { focusTarget } from "../src/features/characters/frame";
import { createBoardStore } from "../src/features/desk/store";
import { CueLinks, setCueLinks } from "../src/features/page/cue-links";
import { cursorIn, el, makeEditor, press } from "./page-helpers";

const arjun = { name: "ARJUN", characterId: "c-arjun", boardId: "b1" };

function setup() {
	const editor = makeEditor(
		[
			el("scene_heading", "INT. KITCHEN - NIGHT"),
			el("character", "ARJUN (V.O.)"),
			el("dialogue", "Hello."),
			el("character", "MEERA"),
		],
		{ extra: [CueLinks] },
	);
	const open = vi.fn();
	setCueLinks(editor, [arjun], open);
	return { editor, open };
}

function cues(editor: ReturnType<typeof setup>["editor"]) {
	return editor.view.dom.querySelectorAll('p[data-element="character"]');
}

// Document position inside the block at `index`.
function posIn(editor: ReturnType<typeof setup>["editor"], index: number) {
	let pos = 0;
	for (let i = 0; i < index; i++) pos += editor.state.doc.child(i).nodeSize;
	return pos + 2;
}

function click(
	editor: ReturnType<typeof setup>["editor"],
	index: number,
	init: MouseEventInit,
) {
	const event = new MouseEvent("click", init);
	return editor.view.someProp("handleClick", (handler) =>
		handler(editor.view, posIn(editor, index), event),
	);
}

describe("cue links", () => {
	it("marks cues that match a character and says how to follow them", () => {
		const { editor } = setup();
		const [linked, plain] = cues(editor);
		expect(linked).toHaveClass("cue-link");
		expect(linked?.getAttribute("title")).toMatch(
			/Ctrl-click or Ctrl\+Enter to open ARJUN on the Desk/,
		);
		expect(plain).not.toHaveClass("cue-link");
		expect(plain?.hasAttribute("title")).toBe(false);
	});

	it("opens the character on Mod-click and leaves plain clicks alone", () => {
		const { editor, open } = setup();
		expect(click(editor, 1, {})).toBeFalsy();
		expect(open).not.toHaveBeenCalled();
		expect(click(editor, 3, { ctrlKey: true })).toBeFalsy();
		expect(click(editor, 1, { ctrlKey: true })).toBe(true);
		expect(open).toHaveBeenCalledWith(arjun);
	});

	it("opens the character with Mod-Enter from the keyboard", () => {
		const { editor, open } = setup();
		cursorIn(editor, 2, 1);
		expect(press(editor, "Enter", { mod: true })).toBe(false);
		cursorIn(editor, 1, 2);
		expect(press(editor, "Enter", { mod: true })).toBe(true);
		expect(open).toHaveBeenCalledWith(arjun);
	});

	it("follows the links when the characters change", () => {
		const { editor, open } = setup();
		setCueLinks(editor, [], open);
		expect(cues(editor)[0]).not.toHaveClass("cue-link");
		expect(click(editor, 1, { ctrlKey: true })).toBeFalsy();
	});
});

describe("focusTarget", () => {
	it("finds an item by id, or a character's frame by the character's id", () => {
		const store = createBoardStore(new Y.Doc());
		const frameId = store.add({
			type: "character",
			characterRef: "c-arjun",
			x: 0,
			y: 0,
		});
		const note = store.add({ type: "text", x: 900, y: 0, text: "Rain" });
		expect(focusTarget(store, note)?.id).toBe(note);
		expect(focusTarget(store, "c-arjun")?.id).toBe(frameId);
		expect(focusTarget(store, "nobody")).toBeUndefined();
	});
});
