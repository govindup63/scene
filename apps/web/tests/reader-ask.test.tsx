import type { ReaderAnchor, ReaderEvent } from "@scene/shared";
import {
	act,
	fireEvent,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Editor } from "@tiptap/core";
import { Collaboration } from "@tiptap/extension-collaboration";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { clearPageState, setPageState } from "../src/features/page/context";
import { scriptSchemaExtensions } from "../src/features/page/schema";
import { ReaderCite } from "../src/features/reader/ask/references";
import { desk, on, script } from "./reader-harness";
import {
	doneEvent,
	type LiveStream,
	liveStream,
	memoryStorage,
	readEvent,
} from "./reader-helpers";

// Every ask request gets a stream the test writes to; everything else goes to the routes.
function answering(
	setUp: (extra: (projectId: string) => Record<string, never>) => unknown,
) {
	const streams: { body: unknown; signal: AbortSignal; stream: LiveStream }[] =
		[];
	setUp(() => ({}));
	const fetchMock = vi.mocked(fetch);
	const answer = fetchMock.getMockImplementation();
	fetchMock.mockImplementation(async (input, init) => {
		if (String(input).endsWith("/reader/ask") && init?.method === "POST") {
			const stream = liveStream();
			streams.push({
				body: JSON.parse(String(init.body)),
				signal: init.signal as AbortSignal,
				stream,
			});
			return new Response(stream.body, {
				headers: { "content-type": "text/event-stream" },
			});
		}
		return (await answer?.(input, init)) ?? new Response();
	});
	return streams;
}

async function openPanel() {
	const user = userEvent.setup();
	await user.click(await screen.findByRole("button", { name: "Reader" }));
	const panel = await screen.findByRole("complementary", {
		name: /Reader|Margin/,
	});
	const field = await within(panel).findByPlaceholderText(
		"Ask about your script",
	);
	return { user, panel, field };
}

const ref = (event: ReaderEvent) => event;
const scriptRef = (anchor: ReaderAnchor = {}) =>
	ref({
		type: "ref",
		ref: { kind: "script", anchor, sceneNumber: 12, label: "Sc. 12, MEERA" },
	});
const boardRef = ref({
	type: "ref",
	ref: {
		kind: "board",
		boardId: "b1",
		itemId: "i1",
		label: "The key stays hidden",
	},
});

let online = true;
beforeEach(() => {
	vi.stubGlobal("localStorage", memoryStorage());
	online = true;
	vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
});
afterEach(() => clearPageState());

describe("asking on the Desk", () => {
	it("sends on Enter and shows the answer as it arrives, references in place", async () => {
		const streams = answering((extra) => desk({ reader: on, extra }));
		const { user, panel, field } = await openPanel();
		await user.type(field, "Where was the key last seen?{Enter}");
		await waitFor(() => expect(streams).toHaveLength(1));
		expect(streams[0]?.body).toEqual({
			messages: [{ role: "user", content: "Where was the key last seen?" }],
		});
		expect(field).toHaveValue("");
		expect(
			within(panel).getByText("Where was the key last seen?"),
		).toBeInTheDocument();

		// One waiting state: the label reads Reading until the first words.
		const answer = await within(panel).findByRole("article", {
			name: "Reading",
		});
		expect(
			within(panel).getByRole("button", { name: "Stop" }),
		).toBeInTheDocument();
		const stream = streams[0]?.stream;
		stream?.send(readEvent);
		stream?.send({ type: "text", delta: "In the drawer, " });
		stream?.send(scriptRef());
		stream?.send({ type: "text", delta: ", and on the board " });
		stream?.send(boardRef);
		stream?.send({ type: "text", delta: "." });
		await waitFor(() => expect(answer).toHaveAccessibleName("Reader"));
		await waitFor(() =>
			expect(answer).toHaveTextContent(
				"In the drawer, Sc. 12, MEERA, and on the board The key stays hidden.",
			),
		);
		const chips = within(answer).getAllByRole("button");
		expect(chips.map((chip) => chip.textContent)).toEqual([
			"Sc. 12, MEERA",
			"The key stays hidden",
		]);
		expect(chips[0]).toHaveClass("font-script");
		expect(chips[1]).toHaveClass("font-sans");
		// What was read waits until the answer is finished.
		expect(answer).not.toHaveTextContent("Read the script");

		stream?.send(doneEvent);
		expect(
			await within(answer).findByText(
				"Read the script, 112 pages, and 3 boards",
			),
		).toHaveClass("text-small", "text-muted");
		expect(
			within(panel).getByRole("button", { name: "Send" }),
		).toBeInTheDocument();
	});

	it("adds a line with Shift-Enter instead of sending", async () => {
		const streams = answering((extra) => desk({ reader: on, extra }));
		const { user, field } = await openPanel();
		await user.type(field, "First line{Shift>}{Enter}{/Shift}second");
		expect(field).toHaveValue("First line\nsecond");
		expect(streams).toHaveLength(0);
	});

	it("offers three example questions that fill the field without sending", async () => {
		const streams = answering((extra) => desk({ reader: on, extra }));
		const { user, panel, field } = await openPanel();
		const examples = [
			"Where was a character last seen?",
			"What does a character want?",
			"Is anything set up and never paid off?",
		];
		for (const example of examples)
			expect(
				within(panel).getByRole("button", { name: example }),
			).toBeInTheDocument();
		await user.click(within(panel).getByRole("button", { name: examples[2] }));
		expect(field).toHaveValue(examples[2]);
		expect(field).toHaveFocus();
		expect(streams).toHaveLength(0);
	});

	it("stops at once and keeps what was written", async () => {
		const streams = answering((extra) => desk({ reader: on, extra }));
		const { user, panel, field } = await openPanel();
		await user.type(field, "Tell me about Meera{Enter}");
		await waitFor(() => expect(streams).toHaveLength(1));
		streams[0]?.stream.send(readEvent);
		streams[0]?.stream.send({ type: "text", delta: "Meera is the" });
		const answer = await within(panel).findByRole("article", {
			name: "Reader",
		});
		await user.click(within(panel).getByRole("button", { name: "Stop" }));
		expect(streams[0]?.signal.aborted).toBe(true);
		expect(answer).toHaveTextContent("Meera is the");
		expect(
			within(panel).getByRole("button", { name: "Send" }),
		).toBeInTheDocument();
	});

	it.each([
		[
			"reader_unavailable",
			"The Reader could not reach the model. Your script is unaffected.",
			true,
		],
		["reader_declined", "The Reader declined to answer that.", false],
		[
			"reader_limit",
			"This instance has reached its limit for the month.",
			false,
		],
	])(
		"says what went wrong (%s) in one sentence, with Try again where it helps",
		async (code, sentence, retry) => {
			const streams = answering((extra) => desk({ reader: on, extra }));
			const { user, panel, field } = await openPanel();
			await user.type(field, "Why?{Enter}");
			await waitFor(() => expect(streams).toHaveLength(1));
			streams[0]?.stream.send({ type: "error", code, message: sentence });
			const answer = await within(panel).findByRole("article");
			const line = await within(answer).findByText(sentence);
			expect(line).toHaveClass("text-body", "text-ink");
			const again = within(panel).queryByRole("button", { name: "Try again" });
			if (!retry) {
				expect(again).toBeNull();
				return;
			}
			expect(again).not.toBeNull();
			if (again) await user.click(again);
			await waitFor(() => expect(streams).toHaveLength(2));
			expect(within(panel).queryByText(sentence)).toBeNull();
		},
	);

	it("says how much it could read when the script was too long for the model", async () => {
		const streams = answering((extra) => desk({ reader: on, extra }));
		const { user, panel, field } = await openPanel();
		await user.type(field, "Summarise{Enter}");
		await waitFor(() => expect(streams).toHaveLength(1));
		const leftOut =
			"The Reader could only read scenes 1 to 84 of 120 with this model.";
		streams[0]?.stream.send({ ...readEvent, left_out: leftOut } as ReaderEvent);
		streams[0]?.stream.send({ type: "text", delta: "It is long." });
		streams[0]?.stream.send(doneEvent);
		expect(await within(panel).findByText(leftOut)).toHaveClass("text-body");
	});

	it("says the Reader needs a connection when offline, and sends nothing", async () => {
		const streams = answering((extra) => desk({ reader: on, extra }));
		const { panel, field } = await openPanel();
		online = false;
		act(() => {
			window.dispatchEvent(new Event("offline"));
		});
		expect(
			await within(panel).findByText(
				"The Reader needs a connection. Your notes are still here.",
			),
		).toBeInTheDocument();
		expect(field).toBeDisabled();
		online = true;
		act(() => {
			window.dispatchEvent(new Event("online"));
		});
		await waitFor(() => expect(field).not.toBeDisabled());
		expect(streams).toHaveLength(0);
	});

	it("opens the board on a board reference", async () => {
		const streams = answering((extra) => desk({ reader: on, extra }));
		const { user, panel, field } = await openPanel();
		await user.type(field, "Where?{Enter}");
		await waitFor(() => expect(streams).toHaveLength(1));
		streams[0]?.stream.send(readEvent);
		streams[0]?.stream.send(boardRef);
		streams[0]?.stream.send(doneEvent);
		await user.click(
			await within(panel).findByRole("button", {
				name: "The key stays hidden",
			}),
		);
		await waitFor(() =>
			expect(screen.getByTestId("location").textContent).toMatch(
				/\/desk\/b1\?focus=i1$/,
			),
		);
	});

	it("starts a new conversation", async () => {
		const streams = answering((extra) => desk({ reader: on, extra }));
		const { user, panel, field } = await openPanel();
		await user.type(field, "Where?{Enter}");
		await waitFor(() => expect(streams).toHaveLength(1));
		streams[0]?.stream.send(readEvent);
		streams[0]?.stream.send({ type: "text", delta: "Here." });
		streams[0]?.stream.send(doneEvent);
		await within(panel).findByText("Here.");
		await user.click(
			within(panel).getByRole("button", { name: "New conversation" }),
		);
		expect(within(panel).queryByText("Here.")).toBeNull();
		expect(
			within(panel).getByRole("button", {
				name: "What does a character want?",
			}),
		).toBeInTheDocument();
		await waitFor(() => expect(field).toHaveFocus());
	});
});

describe("asking on the Script", () => {
	function scriptEditor() {
		const doc = new Y.Doc();
		const editor = new Editor({
			extensions: [
				...scriptSchemaExtensions,
				Collaboration.configure({ document: doc, field: "content" }),
				ReaderCite,
			],
		});
		editor.commands.setContent({
			type: "doc",
			content: [
				{
					type: "sceneHeading",
					content: [{ type: "text", text: "INT. KITCHEN - NIGHT" }],
				},
				{
					type: "action",
					content: [{ type: "text", text: "Meera opens the drawer." }],
				},
				{ type: "character", content: [{ type: "text", text: "MEERA" }] },
				{
					type: "dialogue",
					content: [{ type: "text", text: "The key is gone." }],
				},
			],
		});
		document.body.append(editor.view.dom);
		setPageState({ editor, doc });
		const anchorAt = (index: number) =>
			Y.relativePositionToJSON(
				Y.createRelativePositionFromTypeIndex(
					doc.getXmlFragment("content"),
					index,
				),
			) as ReaderAnchor;
		return { editor, doc, anchorAt };
	}

	it("asks, jumps to the cited line, and is back in the script, all from the keyboard", async () => {
		const { editor, anchorAt } = scriptEditor();
		const streams = answering((extra) => script({ reader: () => on, extra }));
		await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
		const user = userEvent.setup();
		await screen.findByRole("button", { name: "Reader" });

		await user.keyboard("{Control>}j{/Control}");
		const field = await screen.findByPlaceholderText("Ask about your script");
		await waitFor(() => expect(field).toHaveFocus());
		await user.keyboard("Where is the key?{Enter}");
		await waitFor(() => expect(streams).toHaveLength(1));
		// The writer's place in the script goes with the question.
		expect(streams[0]?.body).toMatchObject({
			at: { anchor: expect.any(Object) },
		});
		streams[0]?.stream.send(readEvent);
		streams[0]?.stream.send({ type: "text", delta: "Meera says it in " });
		streams[0]?.stream.send(scriptRef(anchorAt(3)));
		streams[0]?.stream.send(doneEvent);
		const chip = await screen.findByRole("button", { name: "Sc. 12, MEERA" });

		// Shift-Tab from the field reaches the reference.
		await user.keyboard("{Shift>}{Tab}{/Shift}");
		expect(chip).toHaveFocus();
		// jsdom cannot focus contenteditable, so the test sees the editor being asked to.
		const focused = vi.spyOn(editor.view, "focus");
		await user.keyboard("{Enter}");
		expect(editor.state.selection.$from.index(0)).toBe(3);
		await waitFor(() => expect(focused).toHaveBeenCalled());
		expect(editor.view.dom.querySelector(".reader-cited")?.textContent).toBe(
			"The key is gone.",
		);
		editor.destroy();
	});

	it("says so on the reference when its line is gone", async () => {
		const { editor, anchorAt } = scriptEditor();
		const anchor = anchorAt(1);
		const streams = answering((extra) => script({ reader: () => on, extra }));
		const { user, field } = await openPanel();
		await user.type(field, "Where?{Enter}");
		await waitFor(() => expect(streams).toHaveLength(1));
		streams[0]?.stream.send(readEvent);
		streams[0]?.stream.send(scriptRef(anchor));
		streams[0]?.stream.send(doneEvent);
		const chip = await screen.findByRole("button", { name: "Sc. 12, MEERA" });
		act(() => {
			const first = editor.state.doc.child(0).nodeSize;
			editor.commands.deleteRange({
				from: first,
				to: first + editor.state.doc.child(1).nodeSize,
			});
		});
		await waitFor(() =>
			expect(chip).toHaveAccessibleDescription("This line has been deleted."),
		);
		expect(chip).toHaveTextContent("Sc. 12, MEERA, line gone");
		const before = editor.state.selection.from;
		fireEvent.click(chip);
		expect(editor.state.selection.from).toBe(before);
		editor.destroy();
	});
});
