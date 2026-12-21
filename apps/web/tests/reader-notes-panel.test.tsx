import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearPageState } from "../src/features/page/context";
import { readNotes, setNoteStatus } from "../src/features/reader/notes/notes";
import { connected, on } from "./reader-harness";
import { memoryStorage } from "./reader-helpers";
import { destroyEditors, notesScript } from "./reader-notes-harness";
import { addNote, scriptDoc } from "./reader-notes-helpers";

const read = {
	pages: 2,
	scenes: 2,
	boards: 1,
	images: 0,
	transcripts: 0,
	left_out: null,
};

beforeEach(() => {
	vi.stubGlobal("localStorage", memoryStorage());
});

afterEach(() => {
	destroyEditors();
	clearPageState();
});

async function openPanel() {
	const user = userEvent.setup();
	await user.click(
		await screen.findByRole("button", {
			name: /^Reader(, \d+ open notes?)?$/,
		}),
	);
	const panel = await screen.findByRole("complementary", { name: "Margin" });
	return { user, panel };
}

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((r) => {
		resolve = r;
	});
	return { promise, resolve };
}

describe("asking for notes", () => {
	it("reads the scene the cursor is in, shows one Reading state, then what it made and read", async () => {
		const doc = scriptDoc();
		const answer = deferred<{ body: unknown }>();
		const { requests } = notesScript({
			doc,
			reader: on,
			notes: () => answer.promise,
		});
		const { user, panel } = await openPanel();
		const scene = within(panel).getByRole("button", {
			name: "Read this scene",
		});
		expect(
			within(panel).getByRole("button", { name: "Read the script" }),
		).toBeInTheDocument();
		await user.click(scene);
		expect(requests[0]).toMatchObject({
			scope: "scene",
			at: { anchor: expect.any(Object) },
		});
		expect(await within(panel).findByText("Reading")).toBeInTheDocument();
		expect(scene).toBeDisabled();

		addNote(doc, 4, { kind: "continuity", text: "Who told her?" });
		addNote(doc, 2, { kind: "clarity", text: "Which drawer?" });
		await act(async () => answer.resolve({ body: { created: 2, read } }));
		expect(
			await within(panel).findByText(
				"2 new notes. Read the script, 2 pages, and 1 board.",
			),
		).toBeInTheDocument();
		expect(within(panel).queryByText("Reading")).toBeNull();
	});

	it("reads the whole script, and says so when nothing new came of it", async () => {
		const doc = scriptDoc();
		const { requests } = notesScript({
			doc,
			reader: on,
			notes: () => ({ body: { created: 0, read } }),
		});
		const { user, panel } = await openPanel();
		await user.click(
			within(panel).getByRole("button", { name: "Read the script" }),
		);
		expect(requests[0]).toMatchObject({ scope: "script" });
		expect(
			await within(panel).findByText(
				"No new notes. Read the script, 2 pages, and 1 board.",
			),
		).toBeInTheDocument();
	});

	it("says what went wrong in one sentence, with Try again", async () => {
		const doc = scriptDoc();
		let calls = 0;
		notesScript({
			doc,
			reader: on,
			notes: () => {
				calls++;
				return calls === 1
					? {
							status: 502,
							body: {
								error: {
									code: "reader_unavailable",
									message:
										"The Reader could not reach the model. Your script is unaffected.",
								},
							},
						}
					: { body: { created: 0, read } };
			},
		});
		const { user, panel } = await openPanel();
		await user.click(
			within(panel).getByRole("button", { name: "Read this scene" }),
		);
		expect(
			await within(panel).findByText(
				"The Reader could not reach the model. Your script is unaffected.",
			),
		).toBeInTheDocument();
		await user.click(within(panel).getByRole("button", { name: "Try again" }));
		await within(panel).findByText(/^No new notes/);
		expect(calls).toBe(2);
	});
});

describe("the list of notes", () => {
	it("groups open notes under scene headings, each card with its kind, note, line, and who asked", async () => {
		const doc = scriptDoc();
		addNote(doc, 4, { kind: "continuity", text: "Who told her?" });
		addNote(doc, 6, { kind: "setup_payoff", text: "Ravi never comes back." });
		const errors = vi.spyOn(console, "error");
		notesScript({ doc, reader: on });
		const { panel } = await openPanel();
		const notes = await within(panel).findByRole("region", { name: "Notes" });
		const headings = within(notes).getAllByRole("heading", { level: 3 });
		expect(headings.map((h) => h.textContent)).toEqual([
			"1INT. KITCHEN - NIGHT",
			"2EXT. STREET - DAY",
		]);
		const card = within(notes).getByRole("article", { name: /Who told her/ });
		expect(within(card).getByText("Continuity")).toBeInTheDocument();
		expect(within(card).getByText("The key is gone.")).toHaveClass(
			"font-script",
		);
		expect(within(card).getByText(/^Asha, /)).toBeInTheDocument();
		expect(
			within(notes).getByRole("article", { name: /Ravi never comes back/ }),
		).toHaveTextContent("Setup and payoff");
		// The count on the glasses.
		expect(
			screen.getByRole("button", { name: "Reader, 2 open notes" }),
		).toBeInTheDocument();
		// React says nothing about how the groups are keyed.
		expect(errors.mock.calls.flat().join(" ")).not.toMatch(/key/i);
		errors.mockRestore();
	});

	it("resolves and dismisses into the note's map, and shows them again on request, greyed", async () => {
		const doc = scriptDoc();
		const kept = addNote(doc, 4, { text: "Who told her?" });
		addNote(doc, 6, { text: "Ravi never comes back." });
		notesScript({ doc, reader: on });
		const { user, panel } = await openPanel();
		const notes = await within(panel).findByRole("region", { name: "Notes" });
		const card = within(notes).getByRole("article", { name: /Who told her/ });
		await user.click(within(card).getByRole("button", { name: "Resolve" }));
		expect(readNotes(doc).find((n) => n.id === kept)?.status).toBe("resolved");
		await waitFor(() =>
			expect(
				within(notes).queryByRole("article", { name: /Who told her/ }),
			).toBeNull(),
		);
		// Focus moves to the next note rather than being lost.
		await waitFor(() =>
			expect(document.activeElement?.closest("article")).toHaveAccessibleName(
				/Ravi never comes back/,
			),
		);
		const other = within(notes).getByRole("article", {
			name: /Ravi never comes back/,
		});
		await user.click(within(other).getByRole("button", { name: "Dismiss" }));
		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: "Reader" }),
			).toBeInTheDocument(),
		);

		await user.click(
			within(notes).getByRole("button", { name: "Show resolved" }),
		);
		const resolved = within(notes).getByRole("article", {
			name: /Who told her/,
		});
		expect(resolved).toHaveTextContent("Resolved");
		expect(resolved).toHaveAttribute("data-status", "resolved");
		expect(
			within(notes).getByRole("article", { name: /Ravi never comes back/ }),
		).toHaveTextContent("Dismissed");
		await user.click(within(resolved).getByRole("button", { name: "Reopen" }));
		expect(readNotes(doc).find((n) => n.id === kept)?.status).toBe("open");
	});

	it("keeps a detached note's card and says its line is gone", async () => {
		const doc = scriptDoc();
		addNote(doc, 4, { text: "Who told her?" });
		doc.getXmlFragment("content").delete(4, 1);
		notesScript({ doc, reader: on });
		const { panel } = await openPanel();
		const card = await within(panel).findByRole("article", {
			name: /Who told her/,
		});
		expect(card).toHaveTextContent("The line this was about is gone");
	});

	it("scrolls the page to a note's line when it is chosen, and keeps focus on the card", async () => {
		const doc = scriptDoc();
		addNote(doc, 4, { text: "Who told her?" });
		const { editor } = notesScript({ doc, reader: on });
		const { user, panel } = await openPanel();
		const card = await within(panel).findByRole("article", {
			name: /Who told her/,
		});
		const choose = within(card).getByRole("button", { name: /Who told her/ });
		await user.click(choose);
		expect(editor.state.selection.$from.index(0)).toBe(4);
		await waitFor(() => expect(choose).toHaveFocus());
		expect(card).toHaveAttribute("aria-current", "true");
	});

	it("follows another person's changes as they happen", async () => {
		const doc = scriptDoc();
		const id = addNote(doc, 4, { text: "Who told her?" });
		notesScript({ doc, reader: on });
		const { panel } = await openPanel();
		await within(panel).findByRole("article", { name: /Who told her/ });
		act(() => setNoteStatus(doc, id, "resolved"));
		await waitFor(() =>
			expect(
				within(panel).queryByRole("article", { name: /Who told her/ }),
			).toBeNull(),
		);
	});
});

describe("viewers", () => {
	it("see notes, and cannot ask for a reading, resolve, or dismiss", async () => {
		const doc = scriptDoc();
		addNote(doc, 4, { text: "Who told her?" });
		notesScript({ doc, role: "viewer", reader: { ...on, canUse: false } });
		const { panel } = await openPanel();
		const card = await within(panel).findByRole("article", {
			name: /Who told her/,
		});
		expect(
			within(panel).queryByRole("button", { name: "Read this scene" }),
		).toBeNull();
		expect(
			within(panel).queryByRole("button", { name: "Read the script" }),
		).toBeNull();
		expect(within(card).queryByRole("button", { name: "Resolve" })).toBeNull();
		expect(within(card).queryByRole("button", { name: "Dismiss" })).toBeNull();
	});
});

describe("the mark in the margin", () => {
	it("shows the note on hover and focus, and chooses it in the panel when activated", async () => {
		const doc = scriptDoc();
		addNote(doc, 4, { kind: "character", text: "Not her voice." });
		const { editor } = notesScript({ doc, reader: on });
		const mark = await waitFor(() => {
			const found =
				editor.view.dom.querySelector<HTMLElement>(".reader-note-mark");
			if (!found) throw new Error("no mark yet");
			return found;
		});
		const user = userEvent.setup();
		await user.hover(mark);
		const tip = await screen.findByRole("tooltip");
		expect(tip).toHaveTextContent("Character");
		expect(tip).toHaveTextContent("Not her voice.");
		expect(mark).toHaveAttribute("aria-describedby", tip.id);
		await user.unhover(mark);
		await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());

		act(() => mark.focus());
		expect(await screen.findByRole("tooltip")).toHaveTextContent(
			"Not her voice.",
		);
		await user.keyboard("{Enter}");
		const panel = await screen.findByRole("complementary", { name: "Margin" });
		expect(within(panel).getByRole("radio", { name: "Reader" })).toBeChecked();
		const card = await within(panel).findByRole("article", {
			name: /Not her voice/,
		});
		expect(card).toHaveAttribute("aria-current", "true");
		await waitFor(() =>
			expect(document.activeElement?.closest("article")).toBe(card),
		);
	});
});

describe("the mark in focus mode, where the panel is hidden", () => {
	async function focusedMark() {
		const doc = scriptDoc();
		const id = addNote(doc, 4, { kind: "character", text: "Not her voice." });
		const { editor } = notesScript({ doc, reader: on, focus: true });
		const mark = await waitFor(() => {
			const found =
				editor.view.dom.querySelector<HTMLElement>(".reader-note-mark");
			if (!found) throw new Error("no mark yet");
			return found;
		});
		act(() => mark.focus());
		return { doc, id, editor, mark, user: userEvent.setup() };
	}

	it("shows the note where the writer is, with Resolve and Dismiss one key away", async () => {
		const { doc, editor, user } = await focusedMark();
		await user.keyboard("{Enter}");
		const note = await screen.findByRole("dialog", { name: "Reader note" });
		expect(note).toHaveTextContent("Character");
		expect(note).toHaveTextContent("Not her voice.");
		expect(screen.queryByRole("complementary")).toBeNull();
		const resolve = within(note).getByRole("button", { name: "Resolve" });
		await waitFor(() => expect(resolve).toHaveFocus());
		await user.tab();
		expect(within(note).getByRole("button", { name: "Dismiss" })).toHaveFocus();
		await user.tab({ shift: true });
		await user.keyboard("{Enter}");
		expect(readNotes(doc)[0]?.status).toBe("resolved");
		await waitFor(() =>
			expect(screen.queryByRole("dialog", { name: "Reader note" })).toBeNull(),
		);
		// The stroke has gone with the note, so the writer is back in the script.
		await waitFor(() => expect(editor.view.hasFocus()).toBe(true));
	});

	it("goes with Escape, giving the keyboard back to the mark", async () => {
		const { mark, user } = await focusedMark();
		await user.keyboard("{Enter}");
		await screen.findByRole("dialog", { name: "Reader note" });
		await user.keyboard("{Escape}");
		await waitFor(() =>
			expect(screen.queryByRole("dialog", { name: "Reader note" })).toBeNull(),
		);
		expect(mark).toHaveFocus();
	});

	it("shows a viewer the note without Resolve or Dismiss", async () => {
		const doc = scriptDoc();
		addNote(doc, 4, { text: "Not her voice." });
		const { editor } = notesScript({
			doc,
			reader: { ...on, canUse: false },
			role: "viewer",
			focus: true,
		});
		const mark = await waitFor(() => {
			const found =
				editor.view.dom.querySelector<HTMLElement>(".reader-note-mark");
			if (!found) throw new Error("no mark yet");
			return found;
		});
		const user = userEvent.setup();
		await user.click(mark);
		const note = await screen.findByRole("dialog", { name: "Reader note" });
		expect(note).toHaveTextContent("Not her voice.");
		expect(within(note).queryByRole("button", { name: "Resolve" })).toBeNull();
	});
});

describe("when the owner has turned the Reader off", () => {
	it("keeps existing notes readable, in the panel and in the margin, and asks for nothing", async () => {
		const doc = scriptDoc();
		addNote(doc, 4, { text: "Who told her?" });
		const { editor } = notesScript({ doc, reader: connected });
		await waitFor(() =>
			expect(
				editor.view.dom.querySelectorAll(".reader-note-mark"),
			).toHaveLength(1),
		);
		const { panel } = await openPanel();
		const notes = await within(panel).findByRole("region", { name: "Notes" });
		expect(
			within(notes).getByRole("article", { name: /Who told her/ }),
		).toBeInTheDocument();
		expect(
			within(notes).queryByRole("button", { name: "Read this scene" }),
		).toBeNull();
		expect(
			within(panel).getByText(/Turning the Reader on sends/),
		).toBeVisible();
		expect(
			within(panel).queryByPlaceholderText("Ask about your script"),
		).toBeNull();
	});
});

describe("offline", () => {
	it("keeps the notes and makes Read this scene and Read the script unavailable", async () => {
		let online = true;
		vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
		const doc = scriptDoc();
		addNote(doc, 4, { text: "Who told her?" });
		notesScript({ doc, reader: on });
		const { panel } = await openPanel();
		const read = await within(panel).findByRole("button", {
			name: "Read the script",
		});
		online = false;
		act(() => {
			window.dispatchEvent(new Event("offline"));
		});
		await waitFor(() => expect(read).toBeDisabled());
		expect(
			within(panel).getByRole("button", { name: "Read this scene" }),
		).toBeDisabled();
		expect(
			within(panel).getByRole("article", { name: /Who told her/ }),
		).toBeInTheDocument();
		online = true;
		act(() => {
			window.dispatchEvent(new Event("online"));
		});
		await waitFor(() => expect(read).not.toBeDisabled());
	});
});
