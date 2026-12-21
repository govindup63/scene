import { randomUUID } from "node:crypto";
import type { ProjectReaderState, Role } from "@scene/shared";
import { QueryClient } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { createBoardStore } from "../src/features/desk/store";
import { ProjectProvider } from "../src/features/projects/ProjectContext";
import { InterviewButton } from "../src/features/reader/interview/InterviewButton";
import {
	Interview,
	interviewFor,
} from "../src/features/reader/interview/interview";
import { keepAsNote, noteSpot } from "../src/features/reader/interview/keep";
import {
	closeInterview,
	interviewTarget,
	openInterview,
} from "../src/features/reader/interview/store";
import { Providers } from "../src/providers";
import { mockFetch, signedIn } from "./helpers";
import { on, project } from "./reader-harness";
import {
	doneEvent,
	fakeIndexedDB,
	type LiveStream,
	liveStream,
	memoryStorage,
} from "./reader-helpers";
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
	vi.stubGlobal("localStorage", memoryStorage());
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	fakeIndexedDB();
});

const meera = { id: "c-meera", name: "Meera", boardId: "b1" };

// Every interview request gets a stream the test writes to; everything else goes to `routes`.
function interviewing(routes: Parameters<typeof mockFetch>[0]) {
	const fallback = mockFetch(routes);
	const calls: { body: unknown; signal: AbortSignal; stream: LiveStream }[] =
		[];
	const fetchMock = vi.fn(
		async (input: RequestInfo | URL, init?: RequestInit) => {
			if (!String(input).endsWith("/reader/interview"))
				return fallback(input, init);
			const stream = liveStream();
			calls.push({
				body: JSON.parse(String(init?.body)),
				signal: init?.signal as AbortSignal,
				stream,
			});
			return new Response(stream.body, {
				headers: { "content-type": "text/event-stream" },
			});
		},
	);
	vi.stubGlobal("fetch", fetchMock);
	return calls;
}

async function until(check: () => void) {
	await waitFor(check);
}

describe("an interview", () => {
	it("asks as the character, notes what it is built from, and keeps the history in roles", async () => {
		const projectId = `p-${randomUUID()}`;
		const calls = interviewing({});
		const interview = interviewFor("u1", projectId, "c-meera");
		interview.ask("Why did you hide the key?");
		await until(() => expect(calls).toHaveLength(1));
		expect(calls[0]?.body).toEqual({
			characterId: "c-meera",
			messages: [{ role: "user", content: "Why did you hide the key?" }],
		});
		expect(interview.getState().exchanges[0]?.status).toBe("reading");
		calls[0]?.stream.send({ type: "built", notes: 4, lines: 37 });
		calls[0]?.stream.send({ type: "text", delta: "I am " });
		calls[0]?.stream.send({ type: "text", delta: "Meera." });
		calls[0]?.stream.send(doneEvent);
		await until(() =>
			expect(interview.getState().exchanges[0]?.status).toBe("done"),
		);
		expect(interview.getState().exchanges[0]).toMatchObject({
			answer: "I am Meera.",
			built: { notes: 4, lines: 37 },
		});
		interview.ask("And now?");
		await until(() => expect(calls).toHaveLength(2));
		expect(calls[1]?.body).toHaveProperty("messages", [
			{ role: "user", content: "Why did you hide the key?" },
			{ role: "character", content: "I am Meera." },
			{ role: "user", content: "And now?" },
		]);
		calls[1]?.stream.send(doneEvent);
	});

	it("keeps each character's interview apart, and remembers it in this browser", async () => {
		const projectId = `p-${randomUUID()}`;
		const calls = interviewing({});
		const first = interviewFor("u1", projectId, "c-meera");
		first.ask("Who are you?");
		await until(() => expect(calls).toHaveLength(1));
		calls[0]?.stream.send({ type: "built", notes: 1, lines: 2 });
		calls[0]?.stream.send({ type: "text", delta: "Meera." });
		calls[0]?.stream.send(doneEvent);
		await until(() =>
			expect(first.getState().exchanges[0]?.status).toBe("done"),
		);
		const other = interviewFor("u1", projectId, "c-ravi");
		await until(() => expect(other.getState().loaded).toBe(true));
		expect(other.getState().exchanges).toEqual([]);
		await new Promise((resolve) => setTimeout(resolve, 20));
		// A new page load reads what this browser kept.
		const reloaded = new Interview(
			projectId,
			"c-meera",
			`interview/u1/${projectId}/c-meera`,
		);
		await until(() => expect(reloaded.getState().loaded).toBe(true));
		expect(reloaded.getState().exchanges[0]).toMatchObject({
			question: "Who are you?",
			answer: "Meera.",
		});
	});

	it("says there is nothing to build from, in the server's words", async () => {
		const calls = interviewing({});
		const interview = interviewFor("u1", `p-${randomUUID()}`, "c-ghost");
		interview.ask("Hello?");
		await until(() => expect(calls).toHaveLength(1));
		calls[0]?.stream.send({
			type: "error",
			code: "reader_nothing_to_read",
			message:
				"There is nothing to build Ghost from yet: no notes in their frame and no lines.",
		});
		await until(() =>
			expect(interview.getState().nothing).toBe(
				"There is nothing to build Ghost from yet: no notes in their frame and no lines.",
			),
		);
	});

	it("stops when asked and keeps what was said", async () => {
		const calls = interviewing({});
		const interview = interviewFor("u1", `p-${randomUUID()}`, "c-meera");
		interview.ask("Why?");
		await until(() => expect(calls).toHaveLength(1));
		calls[0]?.stream.send({ type: "built", notes: 1, lines: 1 });
		calls[0]?.stream.send({ type: "text", delta: "Because" });
		await until(() =>
			expect(interview.getState().exchanges[0]?.answer).toBe("Because"),
		);
		interview.stop();
		expect(calls[0]?.signal.aborted).toBe(true);
		expect(interview.getState().exchanges[0]?.status).toBe("stopped");
		expect(interview.getState().busy).toBe(false);
	});
});

function frameBoard() {
	const store = createBoardStore(new Y.Doc());
	const frameId = store.add({
		type: "character",
		characterRef: "c-meera",
		x: 100,
		y: 100,
		w: 480,
		h: 360,
	});
	store.add({ type: "text", x: 116, y: 148, text: "Hid the key" });
	store.add({ type: "text", x: 700, y: 100, text: "Not hers" });
	return { store, frameId };
}

describe("keeping an answer as a note", () => {
	it("finds free space inside the frame, clear of what is already there", () => {
		const { store, frameId } = frameBoard();
		const frame = store.get(frameId);
		if (frame?.type !== "character") throw new Error("no frame");
		const spot = noteSpot(store.getItems(), frame, { w: 240, h: 64 });
		expect(spot.x).toBeGreaterThanOrEqual(frame.x);
		expect(spot.y).toBeGreaterThanOrEqual(frame.y);
		expect(spot.x + 240).toBeLessThanOrEqual(frame.x + frame.w);
		expect(spot.y + 64).toBeLessThanOrEqual(frame.y + frame.h);
		const member = store
			.getItems()
			.find((item) => item.type === "text" && item.characterId === "c-meera");
		if (!member) throw new Error("no member");
		const overlaps =
			spot.x < member.x + member.w &&
			member.x < spot.x + 240 &&
			spot.y < member.y + member.h &&
			member.y < spot.y + 64;
		expect(overlaps).toBe(false);
	});

	it("leaves room for a note that has grown taller than it was stored", () => {
		const store = createBoardStore(new Y.Doc());
		const frameId = store.add({
			type: "character",
			characterRef: "c-meera",
			x: 0,
			y: 0,
			w: 480,
			h: 480,
		});
		store.add({
			type: "text",
			x: 16,
			y: 48,
			text: "She hid the brass key under the spoons so that Ravi would have to come home before the rains, and she has never told anyone why.",
		});
		const frame = store.get(frameId);
		if (frame?.type !== "character") throw new Error("no frame");
		const spot = noteSpot(store.getItems(), frame, { w: 240, h: 64 });
		expect(spot.y).toBeGreaterThanOrEqual(48 + 24 + 20 * 5);
	});

	it("adds an index card that belongs to the character and says it came from an interview", () => {
		const { store } = frameBoard();
		const id = keepAsNote(
			store,
			"c-meera",
			"I hid it because Ravi asked me to.",
		);
		const card = id ? store.get(id) : undefined;
		expect(card).toMatchObject({
			type: "text",
			source: "interview",
			characterId: "c-meera",
		});
		expect(card?.type === "text" && card.text.toString()).toBe(
			"I hid it because Ravi asked me to.",
		);
	});

	it("keeps nothing when the character has no frame on the board", () => {
		const store = createBoardStore(new Y.Doc());
		expect(keepAsNote(store, "c-meera", "Hello")).toBeNull();
		expect(store.getItems()).toEqual([]);
	});
});

function renderButton({
	reader = on,
	role = "editor",
}: {
	reader?: ProjectReaderState;
	role?: Role;
}) {
	const id = `p-${randomUUID()}`;
	mockFetch({
		...signedIn,
		[`GET /api/projects/${id}/reader`]: { body: reader },
	});
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	render(
		<MemoryRouter>
			<Providers queryClient={queryClient}>
				<ProjectProvider project={project(id)} role={role} userId="u1">
					<InterviewButton characterId="c-meera" name="Meera" />
				</ProjectProvider>
			</Providers>
		</MemoryRouter>,
	);
	return id;
}

describe("the Interview button", () => {
	it("is a glasses button that opens an interview with the character", async () => {
		const id = renderButton({});
		const user = userEvent.setup();
		await user.click(
			await screen.findByRole("button", { name: "Interview Meera" }),
		);
		expect(interviewTarget(id)).toBe("c-meera");
		act(() => closeInterview(id));
	});

	it("is not there for viewers, or when the Reader is off", async () => {
		renderButton({ role: "viewer", reader: { ...on, canUse: false } });
		renderButton({ reader: { ...on, enabled: false, canUse: false } });
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(screen.queryByRole("button", { name: /Interview/ })).toBeNull();
	});
});

// The Desk through the whole app, with Meera's frame on the board.
function deskWithMeera() {
	const id = `p-${randomUUID()}`;
	const store = createBoardStore(boardDoc("board.b1"));
	const frameId = store.add({
		type: "character",
		characterRef: "c-meera",
		x: 0,
		y: 0,
		w: 480,
		h: 360,
	});
	const calls = interviewing({
		...signedIn,
		[`GET /api/projects/${id}`]: {
			body: { project: project(id), role: "editor" },
		},
		[`GET /api/projects/${id}/boards`]: {
			body: { boards: [{ id: "b1", name: "Desk", position: 0 }] },
		},
		[`GET /api/projects/${id}/characters`]: { body: { characters: [meera] } },
		[`GET /api/projects/${id}/reader`]: { body: on },
	});
	renderAt(`/p/${id}/desk/b1`);
	return { id, store, frameId, calls };
}

async function openOnDesk(id: string) {
	await screen.findByRole("button", { name: "Reader" });
	act(() => openInterview(id, "c-meera"));
	return screen.findByRole("complementary", { name: "Reader" });
}

describe("the interview view on the Desk", () => {
	it("names the character, asks them by name, and sets their answer as script", async () => {
		const { id, calls } = deskWithMeera();
		const panel = await openOnDesk(id);
		expect(
			within(panel).getByRole("heading", { name: "Meera" }),
		).toBeInTheDocument();
		const field = await within(panel).findByPlaceholderText(
			"Ask Meera a question",
		);
		await waitFor(() => expect(field).toHaveFocus());
		const user = userEvent.setup();
		await user.type(field, "Why did you hide the key?{Enter}");
		await until(() => expect(calls).toHaveLength(1));
		expect(within(panel).getByText("Reading")).toBeInTheDocument();
		const question = within(panel).getByText("Why did you hide the key?");
		expect(question.className).not.toMatch(/font-script/);
		calls[0]?.stream.send({ type: "built", notes: 4, lines: 37 });
		calls[0]?.stream.send({ type: "text", delta: "I am Meera." });
		calls[0]?.stream.send(doneEvent);
		expect(
			await within(panel).findByText("From 4 notes and 37 lines"),
		).toHaveClass("text-small", "text-muted");
		const answer = within(panel).getByRole("article", {
			name: "Meera's answer",
		});
		const cue = within(answer).getByText("MEERA");
		const dialogue = within(answer).getByText("I am Meera.");
		expect(cue.closest(".font-script")).not.toBeNull();
		expect(cue.closest(".text-pencil")).not.toBeNull();
		expect(dialogue.closest(".font-script")).not.toBeNull();
		expect(dialogue.closest(".text-pencil")).not.toBeNull();
		// The real proportions: the cue sits further in than the dialogue.
		expect(Number.parseFloat(cue.style.marginLeft)).toBeGreaterThan(
			Number.parseFloat(dialogue.style.marginLeft),
		);
		act(() => closeInterview(id));
	});

	it("keeps an answer as a note inside the character's frame, quietly", async () => {
		const { id, store, frameId, calls } = deskWithMeera();
		const panel = await openOnDesk(id);
		const user = userEvent.setup();
		await user.type(
			await within(panel).findByPlaceholderText("Ask Meera a question"),
			"What do you want?{Enter}",
		);
		await until(() => expect(calls).toHaveLength(1));
		calls[0]?.stream.send({ type: "built", notes: 0, lines: 3 });
		calls[0]?.stream.send({ type: "text", delta: "To leave the village." });
		calls[0]?.stream.send(doneEvent);
		const keep = await within(panel).findByRole("button", {
			name: "Keep as a note",
		});
		await user.click(keep);
		const frame = store.get(frameId);
		const card = store
			.getItems()
			.find((item) => item.type === "text" && item.source === "interview");
		expect(card).toMatchObject({ characterId: "c-meera" });
		expect(card?.type === "text" && card.text.toString()).toBe(
			"To leave the village.",
		);
		if (!card || !frame) throw new Error("missing");
		expect(card.x).toBeGreaterThanOrEqual(frame.x);
		expect(card.y + card.h).toBeLessThanOrEqual(frame.y + frame.h);
		expect(
			within(panel).getByRole("button", { name: "Kept as a note" }),
		).toHaveFocus();
		act(() => closeInterview(id));
	});

	it("shows the server's sentence and no field when there is nothing to build from", async () => {
		const { id, calls } = deskWithMeera();
		const panel = await openOnDesk(id);
		const user = userEvent.setup();
		await user.type(
			await within(panel).findByPlaceholderText("Ask Meera a question"),
			"Hello?{Enter}",
		);
		await until(() => expect(calls).toHaveLength(1));
		calls[0]?.stream.send({
			type: "error",
			code: "reader_nothing_to_read",
			message:
				"There is nothing to build Meera from yet: no notes in their frame and no lines.",
		});
		const answer = await within(panel).findByRole("article", {
			name: "Meera's answer",
		});
		expect(
			await within(answer).findByText(
				"There is nothing to build Meera from yet: no notes in their frame and no lines.",
			),
		).toBeInTheDocument();
		expect(
			within(panel).queryByPlaceholderText("Ask Meera a question"),
		).toBeNull();
		act(() => closeInterview(id));
	});

	it("goes back to the ordinary Reader view", async () => {
		const { id } = deskWithMeera();
		const panel = await openOnDesk(id);
		const user = userEvent.setup();
		await user.click(
			within(panel).getByRole("button", { name: "Back to the Reader" }),
		);
		const field = await within(panel).findByPlaceholderText(
			"Ask about your script",
		);
		await waitFor(() => expect(field).toHaveFocus());
		expect(interviewTarget(id)).toBeNull();
	});
});
