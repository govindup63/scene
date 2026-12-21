import type { SuggestRequest } from "@scene/shared";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearPageState } from "../src/features/page/context";
import { pendingSuggestion } from "../src/features/reader/pencil/suggestion";
import { on } from "./reader-harness";
import {
	doneEvent,
	type LiveStream,
	liveStream,
	memoryStorage,
} from "./reader-helpers";
import { destroyEditors, notesScript } from "./reader-notes-harness";
import { scriptDoc } from "./reader-notes-helpers";

beforeEach(() => {
	vi.stubGlobal("localStorage", memoryStorage());
});

afterEach(() => {
	destroyEditors();
	clearPageState();
});

function at(editor: Editor, index: number, offset = 0): number {
	let pos = 0;
	for (let i = 0; i < index; i++) pos += editor.state.doc.child(i).nodeSize;
	return pos + 1 + offset;
}

function select(editor: Editor, from: number, to = from) {
	editor.view.dispatch(
		editor.state.tr.setSelection(
			TextSelection.create(editor.state.doc, from, to),
		),
	);
}

function setup({
	role = "owner" as const,
	reader = on,
	focused = true,
}: {
	role?: "owner" | "viewer";
	reader?: typeof on;
	focused?: boolean;
} = {}) {
	const calls: { body: SuggestRequest; stream: LiveStream }[] = [];
	const { editor } = notesScript({
		doc: scriptDoc(),
		role,
		reader,
		suggest: (body) => {
			const stream = liveStream();
			calls.push({ body: body as SuggestRequest, stream });
			return new Response(stream.body, {
				headers: { "content-type": "text/event-stream" },
			});
		},
	});
	// jsdom cannot focus contenteditable; the Page asks whether the writer is in the script.
	const hasFocus = vi.spyOn(editor.view, "hasFocus").mockReturnValue(focused);
	return { editor, calls, hasFocus, user: userEvent.setup() };
}

async function modJ(user: ReturnType<typeof userEvent.setup>) {
	await screen.findByRole("button", { name: /^Reader$/ });
	await user.keyboard("{Control>}j{/Control}");
}

async function modShiftJ(user: ReturnType<typeof userEvent.setup>) {
	await screen.findByRole("button", { name: /^Reader$/ });
	await user.keyboard("{Control>}{Shift>}j{/Shift}{/Control}");
}

describe("Mod-J in the script", () => {
	it("asks the Reader with the cursor in a line", async () => {
		const { editor, user } = setup();
		select(editor, at(editor, 4, 3));
		await modJ(user);
		expect(
			await screen.findByPlaceholderText("Ask about your script"),
		).toBeInTheDocument();
		expect(screen.queryByRole("dialog", { name: "Blue pencil" })).toBeNull();
	});

	it("opens the blue pencil for selected text, with the field focused", async () => {
		const { editor, user } = setup();
		select(editor, at(editor, 4, 4), at(editor, 4, 7));
		await modJ(user);
		const popover = await screen.findByRole("dialog", { name: "Blue pencil" });
		const actions = within(popover).getAllByRole("button");
		expect(actions.map((button) => button.textContent)).toEqual([
			"Other ways to say this",
			"Tighten",
			"Continue from here",
		]);
		const field = within(popover).getByRole("textbox", {
			name: "Tell the Reader what to do",
		});
		await waitFor(() => expect(field).toHaveFocus());
		expect(field).toHaveAttribute("placeholder", "Tell the Reader what to do");
		expect(screen.queryByPlaceholderText("Ask about your script")).toBeNull();
	});

	it("asks the Reader when the writer is not in the script, selection or not", async () => {
		const { editor, user } = setup({ focused: false });
		select(editor, at(editor, 4, 4), at(editor, 4, 7));
		await modJ(user);
		expect(
			await screen.findByPlaceholderText("Ask about your script"),
		).toBeInTheDocument();
		expect(screen.queryByRole("dialog", { name: "Blue pencil" })).toBeNull();
	});

	it("never opens the blue pencil for a viewer", async () => {
		const { editor, user } = setup({
			role: "viewer",
			reader: { ...on, canUse: false },
		});
		editor.setEditable(false);
		select(editor, at(editor, 4, 4), at(editor, 4, 7));
		await modJ(user);
		expect(
			await screen.findByText("Only editors and owners can ask the Reader."),
		).toBeInTheDocument();
		await modShiftJ(user);
		expect(screen.queryByRole("dialog", { name: "Blue pencil" })).toBeNull();
		expect(screen.queryByRole("button", { name: "Blue pencil" })).toBeNull();
	});
});

describe("Mod-Shift-J and the toolbar's Blue pencil", () => {
	it("open the blue pencil at the cursor", async () => {
		const { editor, user } = setup();
		select(editor, at(editor, 4, 3));
		await modShiftJ(user);
		const popover = await screen.findByRole("dialog", { name: "Blue pencil" });
		for (const button of within(popover).getAllByRole("button"))
			expect(button).toBeEnabled();
		await user.keyboard("{Escape}");
		await waitFor(() =>
			expect(screen.queryByRole("dialog", { name: "Blue pencil" })).toBeNull(),
		);
		await user.click(screen.getByRole("button", { name: "Blue pencil" }));
		expect(
			await screen.findByRole("dialog", { name: "Blue pencil" }),
		).toBeInTheDocument();
	});

	it("in an empty line, only carry on from here, with or without an instruction", async () => {
		const { editor, calls, user } = setup();
		editor.commands.insertContentAt(editor.state.doc.content.size, {
			type: "action",
		});
		select(editor, at(editor, 7));
		await modShiftJ(user);
		const popover = await screen.findByRole("dialog", { name: "Blue pencil" });
		expect(
			within(popover).getByRole("button", { name: "Other ways to say this" }),
		).toBeDisabled();
		expect(
			within(popover).getByRole("button", { name: "Tighten" }),
		).toBeDisabled();
		expect(
			within(popover).getByRole("button", { name: "Continue from here" }),
		).toBeEnabled();
		await user.type(
			within(popover).getByRole("textbox", {
				name: "Tell the Reader what to do",
			}),
			"a storm comes{Enter}",
		);
		await waitFor(() => expect(calls).toHaveLength(1));
		expect(calls[0]?.body).toMatchObject({
			mode: "continue",
			instruction: "a storm comes",
		});
	});
});

describe("the blue pencil", () => {
	it("sends what is typed in the field as a rewrite, and gives the keyboard back to the script", async () => {
		const { editor, calls, hasFocus, user } = setup();
		select(editor, at(editor, 4, 3));
		await modShiftJ(user);
		const popover = await screen.findByRole("dialog", { name: "Blue pencil" });
		hasFocus.mockReturnValue(false);
		const focus = vi.spyOn(editor.view, "focus");
		await user.type(
			within(popover).getByRole("textbox", {
				name: "Tell the Reader what to do",
			}),
			"angrier{Enter}",
		);
		await waitFor(() => expect(calls).toHaveLength(1));
		expect(calls[0]?.body).toMatchObject({
			mode: "rewrite",
			instruction: "angrier",
		});
		await waitFor(() =>
			expect(screen.queryByRole("dialog", { name: "Blue pencil" })).toBeNull(),
		);
		await waitFor(() => expect(focus).toHaveBeenCalled());
		// Reading sits where the suggestion will be.
		expect(
			editor.view.dom.querySelector(".reader-suggestion")?.textContent,
		).toContain("Reading");
		act(() => calls[0]?.stream.send(doneEvent));
	});

	it.each([
		["Other ways to say this", { mode: "alternatives" }],
		["Tighten", { mode: "rewrite", instruction: "Tighten" }],
		["Continue from here", { mode: "continue" }],
	])("%s asks for that", async (name, expected) => {
		const { editor, calls, user } = setup();
		select(editor, at(editor, 4, 3));
		await modShiftJ(user);
		const popover = await screen.findByRole("dialog", { name: "Blue pencil" });
		await user.click(within(popover).getByRole("button", { name }));
		await waitFor(() => expect(calls).toHaveLength(1));
		expect(calls[0]?.body).toMatchObject(expected);
		expect(pendingSuggestion(editor.state)?.mode).toBe(expected.mode);
	});

	it("closes on Escape, asking nothing, and gives the keyboard back to the script", async () => {
		const { editor, calls, hasFocus, user } = setup();
		select(editor, at(editor, 4, 3));
		await modShiftJ(user);
		await screen.findByRole("dialog", { name: "Blue pencil" });
		hasFocus.mockReturnValue(false);
		const focus = vi.spyOn(editor.view, "focus");
		await user.keyboard("{Escape}");
		await waitFor(() =>
			expect(screen.queryByRole("dialog", { name: "Blue pencil" })).toBeNull(),
		);
		await waitFor(() => expect(focus).toHaveBeenCalled());
		expect(calls).toHaveLength(0);
		expect(pendingSuggestion(editor.state)).toBeNull();
	});

	it("tells screen readers what arrived and which keys take it", async () => {
		const { editor, calls, user } = setup();
		select(editor, at(editor, 4, 3));
		await modShiftJ(user);
		const popover = await screen.findByRole("dialog", { name: "Blue pencil" });
		await user.click(
			within(popover).getByRole("button", { name: "Other ways to say this" }),
		);
		await waitFor(() => expect(calls).toHaveLength(1));
		act(() => {
			for (const index of [0, 1, 2])
				calls[0]?.stream.send({
					type: "suggestion",
					index,
					elements: [
						{ type: "dialogue", content: [{ text: `Line ${index}` }] },
					],
				});
			calls[0]?.stream.send(doneEvent);
		});
		await waitFor(() =>
			expect(screen.getByTestId("pencil-status")).toHaveTextContent(
				"3 alternatives from the Reader beneath the line. Up and Down choose, Accept is Ctrl Enter, Discard is Escape.",
			),
		);
	});
});
