import {
	act,
	fireEvent,
	renderHook,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { SHORTCUT_GROUPS } from "../src/components/ShortcutSheet";
import { useMarginOpen } from "../src/features/characters/margin";
import { createBoardStore } from "../src/features/desk/store";
import { TOOLS } from "../src/features/desk/tools";
import { CueLinks, setCueLinks } from "../src/features/page/cue-links";
import { ELEMENT_SHORTCUTS } from "../src/features/page/keymap";
import { ELEMENT_LABELS } from "../src/features/page/schema";
import {
	PENCIL_SHORTCUT,
	pageShortcut,
	READER_SHORTCUT,
} from "../src/features/page/shortcuts";
import { useReaderShortcut } from "../src/features/reader/shortcut";
import { isShortcut } from "../src/lib/keys";
import { mockFetch, signedIn } from "./helpers";
import { cursorIn, el, makeEditor } from "./page-helpers";
import { renderAt } from "./render";

const docs = new Map<string, Y.Doc>();

function boardDoc(name: string) {
	let doc = docs.get(name);
	if (!doc) {
		doc = new Y.Doc();
		docs.set(name, doc);
	}
	return doc;
}

vi.mock("../src/lib/collab", () => ({
	useCollabDoc: (name: string) => ({
		doc: boardDoc(name),
		provider: {},
		status: "saved",
		ready: true,
		deniedReason: null,
	}),
	userColor: () => "#000000",
}));

beforeEach(() => {
	docs.clear();
	const values = new Map<string, string>();
	vi.stubGlobal("localStorage", {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => values.set(key, value),
		removeItem: (key: string) => values.delete(key),
	});
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
});

// A key press in the keymap form ("Mod-Shift-z") as the browser reports it. Mod is Ctrl here,
// as on any machine that is not a Mac.
function press(
	keys: string,
	target: Element = document.body,
	{ release = true } = {},
) {
	const parts = keys.split("-");
	const key = parts.pop() ?? "";
	const code = /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key;
	const init = {
		key: parts.includes("Shift") && key.length === 1 ? key.toUpperCase() : key,
		code,
		ctrlKey: parts.includes("Mod"),
		shiftKey: parts.includes("Shift"),
		altKey: parts.includes("Alt"),
		bubbles: true,
		cancelable: true,
	};
	const handled = fireEvent.keyDown(target, init);
	// React Flow matches a key only while it is the one key held down.
	if (release) fireEvent.keyUp(target, init);
	return handled;
}

// Whether the script editor does something with the keys.
function editorHandles(keys: string): boolean {
	const editor = makeEditor([el("action", "Rain."), el("character", "ARJUN")], {
		extra: [CueLinks],
	});
	setCueLinks(
		editor,
		[{ name: "ARJUN", characterId: "c1", boardId: "b1" }],
		() => {},
	);
	cursorIn(editor, 1, 2);
	return !press(keys, editor.view.dom);
}

const entries = SHORTCUT_GROUPS.flatMap((group) =>
	group.entries.flatMap((entry) =>
		entry.keys.map((keys) => ({ group: group.name, label: entry.label, keys })),
	),
);

describe("the shortcut sheet", () => {
	it("lists the Desk tools from the Desk's own list, in its order", () => {
		const desk = SHORTCUT_GROUPS.find((group) => group.name === "Desk");
		expect(
			desk?.entries.slice(0, TOOLS.length).map((entry) => entry.keys),
		).toEqual(TOOLS.map((tool) => [tool.key]));
		expect(
			desk?.entries.slice(0, TOOLS.length).map((entry) => entry.label),
		).toEqual(TOOLS.map((tool) => tool.label));
	});

	it("lists focus mode, the title page, and the margin with the keys the Page answers to", () => {
		const script = SHORTCUT_GROUPS.find((group) => group.name === "Script");
		const keys = (label: string) =>
			script?.entries.find((entry) => entry.label === label)?.keys;
		expect(keys("Focus mode")).toEqual(["Mod-Shift-F"]);
		expect(keys("Title page")).toEqual(["Mod-Alt-T"]);
		expect(keys("Margin")).toEqual(["Mod-\\"]);
	});
});

describe("every listed shortcut has a handler", () => {
	const scriptEditorKeys = new Set([
		...ELEMENT_SHORTCUTS.map(({ key }) => key),
		"Tab",
		"Shift-Tab",
		"Mod-b",
		"Mod-i",
		"Mod-u",
		"Mod-Enter",
	]);

	it.each(
		entries.filter(
			(entry) => entry.group === "Script" && scriptEditorKeys.has(entry.keys),
		),
	)("Script: $label ($keys) is handled by the editor", ({ keys }) => {
		expect(editorHandles(keys)).toBe(true);
	});

	it("labels each element shortcut with the element it makes", () => {
		for (const { type, key } of ELEMENT_SHORTCUTS) {
			expect(entries).toContainEqual({
				group: "Script",
				label: ELEMENT_LABELS[type],
				keys: key,
			});
		}
	});

	it("Script: Margin opens and closes the margin", () => {
		const margin = entries.find((entry) => entry.label === "Margin");
		const { result } = renderHook(() => useMarginOpen("p1"));
		expect(result.current[0]).toBe(false);
		act(() => {
			press(margin?.keys ?? "");
		});
		expect(result.current[0]).toBe(true);
	});

	it.each([
		["Focus mode", "focus"],
		["Title page", "title-page"],
	])("Script: %s is a key the Page acts on", (label, action) => {
		const entry = entries.find((e) => e.label === label);
		const event = new KeyboardEvent("keydown", {});
		let seen: KeyboardEvent = event;
		document.addEventListener("keydown", (e) => (seen = e), { once: true });
		press(entry?.keys ?? "");
		expect(pageShortcut(seen)).toBe(action);
	});

	it.each(["Script", "Desk"])(
		"%s: Ask the Reader goes to the Reader when it is there, and is left alone when not",
		(group) => {
			const entry = entries.find(
				(e) => e.group === group && e.label === "Ask the Reader",
			);
			expect(entry?.keys).toBe("Mod-J");
			let present = true;
			const open = vi.fn(() => present);
			renderHook(() => useReaderShortcut(open));
			expect(press(entry?.keys ?? "")).toBe(false);
			expect(open).toHaveBeenCalledTimes(1);
			present = false;
			// Nothing to open: the browser keeps the key.
			expect(press(entry?.keys ?? "")).toBe(true);
		},
	);

	it("Script: Blue pencil opens the blue pencil when it can be used, and is left alone when not", () => {
		const entry = entries.find(
			(e) => e.group === "Script" && e.label === "Blue pencil",
		);
		expect(entry?.keys).toBe(PENCIL_SHORTCUT);
		let usable = true;
		const open = vi.fn(() => usable);
		renderHook(() => useReaderShortcut(open, PENCIL_SHORTCUT));
		expect(press(entry?.keys ?? "")).toBe(false);
		expect(open).toHaveBeenCalledTimes(1);
		usable = false;
		expect(press(entry?.keys ?? "")).toBe(true);
		// Mod-J alone is not the blue pencil's key.
		press(READER_SHORTCUT);
		expect(open).toHaveBeenCalledTimes(2);
	});

	it("Script: Leave focus mode is Escape", () => {
		const entry = entries.find((e) => e.label === "Leave focus mode");
		expect(entry?.keys).toBe("Escape");
	});

	it("Desk: every letter, Escape, undo, redo, duplicate, and delete act on the board", async () => {
		mockFetch({
			...signedIn,
			"GET /api/projects/p1": {
				body: {
					project: {
						id: "p1",
						name: "Monsoon",
						format: "film",
						createdAt: "",
						updatedAt: "",
					},
					role: "editor",
				},
			},
			"GET /api/projects/p1/boards": {
				body: { boards: [{ id: "b1", name: "Desk", position: 0 }] },
			},
		});
		renderAt("/p/p1/desk/b1");
		const tools = await screen.findByRole("toolbar", { name: "Board tools" });
		const desk = entries.filter((entry) => entry.group === "Desk");
		const keysFor = (label: string) =>
			desk.filter((e) => e.label === label).map((e) => e.keys);

		for (const tool of ["Text", "Draw", "Arrow", "Select"]) {
			press(keysFor(tool)[0] ?? "");
			expect(within(tools).getByRole("button", { name: tool })).toHaveAttribute(
				"aria-pressed",
				"true",
			);
		}
		press(keysFor("Draw")[0] ?? "");
		press(keysFor("Back to Select")[0] ?? "");
		expect(
			within(tools).getByRole("button", { name: "Select" }),
		).toHaveAttribute("aria-pressed", "true");

		const opened = vi.spyOn(screen.getByLabelText("Upload files"), "click");
		press(keysFor("Upload")[0] ?? "");
		expect(opened).toHaveBeenCalled();

		press(keysFor("Character")[0] ?? "");
		const dialog = await screen.findByRole("dialog", { name: "New character" });
		await userEvent.setup().keyboard("{Escape}");
		await waitFor(() => expect(dialog).not.toBeInTheDocument());

		// A note made on the board itself, so it is this board's own undo history.
		const pane = document.querySelector(".react-flow__pane");
		if (!pane) throw new Error("no board pane");
		fireEvent.doubleClick(pane);
		const store = createBoardStore(boardDoc("board.b1"));
		const notes = () => store.getItems().length;
		await waitFor(() => expect(notes()).toBe(1));
		// An empty note goes when it loses focus, so this one gets a word first.
		const note = await screen.findByLabelText("Note");
		await userEvent.setup().type(note, "Rain");
		act(() => note.blur());
		expect(notes()).toBe(1);
		// Typing and the note's first measurement are changes of their own, so undoing back to
		// an empty board can take a few presses.
		const undoAll = () => {
			for (let i = 0; i < 10 && notes() > 0; i++)
				act(() => {
					press(keysFor("Undo")[0] ?? "");
				});
		};
		undoAll();
		expect(notes()).toBe(0);
		for (const keys of keysFor("Redo")) {
			undoAll();
			act(() => {
				press(keys);
			});
			expect(notes()).toBe(1);
		}

		const node = await waitFor(() => {
			const found = document.querySelector<HTMLElement>(".react-flow__node");
			if (!found) throw new Error("no node yet");
			return found;
		});
		fireEvent.click(node);
		await waitFor(() => expect(node).toHaveClass("selected"));
		// "Arrows" stands for any arrow key.
		const arrow = (label: string) =>
			(keysFor(label)[0] ?? "").replace("Arrows", "ArrowRight");
		const first = () => store.getItems()[0];
		const { x, w } = first() ?? { x: 0, w: 0 };
		act(() => {
			press(arrow("Move the selected item"), node);
		});
		await waitFor(() => expect(first()?.x).toBeGreaterThan(x));
		act(() => {
			press(arrow("Resize the selected item"), node);
		});
		expect(first()?.w).toBe(w + 8);
		act(() => {
			press(keysFor("Duplicate")[0] ?? "");
		});
		await waitFor(() => expect(notes()).toBe(2));
		for (const keys of keysFor("Delete")) {
			const before = notes();
			const selected = await waitFor(() => {
				const found = document.querySelector<HTMLElement>(
					".react-flow__node.selected",
				);
				if (!found) throw new Error("nothing selected");
				return found;
			});
			fireEvent.click(selected);
			act(() => {
				press(keys, document.body, { release: false });
			});
			await waitFor(() => expect(notes()).toBe(before - 1));
			// React Flow deletes while the key is down, so it is let go only afterwards.
			fireEvent.keyUp(document.body, { key: keys, code: keys });
			const next = document.querySelector<HTMLElement>(".react-flow__node");
			if (next) fireEvent.click(next);
		}
	});

	it("General: ? and Escape are what the sheet says", () => {
		const general = entries.filter((entry) => entry.group === "General");
		expect(general.map((e) => e.keys)).toEqual(["?", "Escape"]);
	});

	it("covers every entry in the sheet", () => {
		// A new entry needs its own check above; this fails until it has one.
		const checked = new Set([
			...ELEMENT_SHORTCUTS.map(({ type }) => `Script/${ELEMENT_LABELS[type]}`),
			"Script/Next element",
			"Script/Previous element",
			"Script/Bold",
			"Script/Italic",
			"Script/Underline",
			"Script/Open a character cue on the Desk",
			"Script/Margin",
			"Script/Focus mode",
			"Script/Leave focus mode",
			"Script/Title page",
			"Script/Ask the Reader",
			"Script/Blue pencil",
			"Desk/Ask the Reader",
			...TOOLS.map((tool) => `Desk/${tool.label}`),
			"Desk/Back to Select",
			"Desk/Move the selected item",
			"Desk/Resize the selected item",
			"Desk/Duplicate",
			"Desk/Delete",
			"Desk/Undo",
			"Desk/Redo",
			"General/Keyboard shortcuts",
			"General/Close a dialog, menu, or notice",
		]);
		for (const entry of entries)
			expect(checked).toContain(`${entry.group}/${entry.label}`);
	});

	it("matches letters by the key's place, so Alt and Shift do not change them", () => {
		const event = new KeyboardEvent("keydown", {
			key: "†",
			code: "KeyT",
			metaKey: true,
			altKey: true,
		});
		expect(isShortcut(event, "Mod-Alt-T")).toBe(true);
		expect(isShortcut(event, "Mod-T")).toBe(false);
	});
});
