import { randomUUID } from "node:crypto";
import type { ProjectReaderState, Role } from "@scene/shared";
import { QueryClient } from "@tanstack/react-query";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { DeskContext } from "../src/features/desk/context";
import { createBoardStore, type DeskItem } from "../src/features/desk/store";
import { ProjectProvider } from "../src/features/projects/ProjectContext";
import { ItemReaderActions } from "../src/features/reader/desk/actions";
import { deskJobsFor } from "../src/features/reader/desk/jobs";
import { SENTENCES } from "../src/features/reader/failures";
import { Providers } from "../src/providers";
import { mockFetch, signedIn } from "./helpers";
import { on, project } from "./reader-harness";
import { memoryStorage } from "./reader-helpers";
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
});

function addImage(
	store: ReturnType<typeof createBoardStore>,
	x = 0,
	fileName = "lighthouse.png",
) {
	return store.add({
		type: "image",
		x,
		y: 0,
		fileId: `f-${fileName}`,
		fileName,
		mime: "image/png",
	});
}

// The server writes a description into the board document; here the test plays the server.
function describeOnServer(doc: Y.Doc, itemId: string, description: string) {
	const item = doc.getMap<Y.Map<unknown>>("items").get(itemId);
	item?.set("description", description);
	item?.set("describedBy", "reader");
}

describe("the board store and the Reader's fields", () => {
	it("reads a description and who wrote it, and a writer's edit makes it theirs", () => {
		const doc = new Y.Doc();
		const store = createBoardStore(doc);
		const id = addImage(store);
		expect(store.get(id)).not.toHaveProperty("description");
		describeOnServer(doc, id, "A lighthouse at dusk.");
		expect(store.get(id)).toMatchObject({
			description: "A lighthouse at dusk.",
			describedBy: "reader",
		});
		store.setDescription(id, "A lighthouse at dawn.");
		expect(store.get(id)).toMatchObject({
			description: "A lighthouse at dawn.",
			describedBy: "writer",
		});
	});

	it("reads a note's source and adds a note with one", () => {
		const store = createBoardStore(new Y.Doc());
		const id = store.add({
			type: "text",
			x: 0,
			y: 0,
			text: "I never wanted the key.",
			source: "interview",
		});
		expect(store.get(id)).toMatchObject({ type: "text", source: "interview" });
		const plain = store.add({ type: "text", x: 400, y: 0, text: "Mine" });
		expect(store.get(plain)).not.toHaveProperty("source");
	});
});

function deferred<T>() {
	let resolve!: (value: T) => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<T>((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}

// Answers describe requests one at a time, as the test says.
function mockDescribe() {
	const pending: {
		itemId: string;
		answer: ReturnType<typeof deferred<Response>>;
		signal?: AbortSignal | null;
	}[] = [];
	const fallback = mockFetch({ ...signedIn });
	const fetchMock = vi.fn(
		async (input: RequestInfo | URL, init?: RequestInit) => {
			const path = String(input);
			if (path.endsWith("/reader/describe")) {
				const answer = deferred<Response>();
				const body = JSON.parse(String(init?.body)) as { itemId: string };
				const signal = init?.signal;
				signal?.addEventListener("abort", () =>
					answer.reject(new DOMException("Aborted", "AbortError")),
				);
				pending.push({ itemId: body.itemId, answer, signal });
				return answer.promise;
			}
			return fallback(input, init);
		},
	);
	vi.stubGlobal("fetch", fetchMock);
	const ok = (text: string) =>
		new Response(JSON.stringify({ description: text }), {
			headers: { "content-type": "application/json" },
		});
	const failed = () =>
		new Response(
			JSON.stringify({
				error: { code: "reader_unavailable", message: SENTENCES.unreachable },
			}),
			{ status: 502, headers: { "content-type": "application/json" } },
		);
	return { pending, ok, failed };
}

async function flush() {
	await act(async () => {
		await new Promise((resolve) => setTimeout(resolve, 0));
	});
}

describe("describing images", () => {
	it("describes one image, and the line says nothing once it lands", async () => {
		const describe = mockDescribe();
		const jobs = deskJobsFor(`p-${randomUUID()}`, "b1");
		const done = jobs.describe("i1");
		expect(jobs.getState().working.has("i1")).toBe(true);
		await flush();
		describe.pending[0]?.answer.resolve(describe.ok("A lighthouse."));
		await done;
		expect(jobs.getState()).toMatchObject({ all: null, message: null });
		expect(jobs.getState().working.size).toBe(0);
	});

	it("says what went wrong in one sentence when describing fails", async () => {
		const describe = mockDescribe();
		const jobs = deskJobsFor(`p-${randomUUID()}`, "b1");
		const done = jobs.describe("i1");
		await flush();
		describe.pending[0]?.answer.resolve(describe.failed());
		await done;
		expect(jobs.getState().message).toBe(SENTENCES.unreachable);
	});

	it("describes all, one at a time, counting as it goes", async () => {
		const describe = mockDescribe();
		const jobs = deskJobsFor(`p-${randomUUID()}`, "b1");
		const done = jobs.describeAll(["i1", "i2", "i3"]);
		await flush();
		expect(describe.pending).toHaveLength(1);
		expect(jobs.getState().all).toEqual({ done: 0, total: 3 });
		describe.pending[0]?.answer.resolve(describe.ok("One."));
		await flush();
		expect(describe.pending.map((call) => call.itemId)).toEqual(["i1", "i2"]);
		expect(jobs.getState().all).toEqual({ done: 1, total: 3 });
		describe.pending[1]?.answer.resolve(describe.ok("Two."));
		await flush();
		describe.pending[2]?.answer.resolve(describe.ok("Three."));
		await done;
		expect(jobs.getState().all).toBeNull();
		expect(jobs.getState().message).toBe("Described 3 images.");
	});

	it("stops describing all at once when asked, cancelling the image in progress", async () => {
		const describe = mockDescribe();
		const jobs = deskJobsFor(`p-${randomUUID()}`, "b1");
		const done = jobs.describeAll(["i1", "i2", "i3"]);
		await flush();
		describe.pending[0]?.answer.resolve(describe.ok("One."));
		await flush();
		jobs.stop();
		// The second image's request is cancelled; nothing waits for it to finish.
		await done;
		expect(describe.pending).toHaveLength(2);
		expect(describe.pending[1]?.signal?.aborted).toBe(true);
		expect(jobs.getState().all).toBeNull();
		expect(jobs.getState().working.size).toBe(0);
		expect(jobs.getState().message).toBe("Stopped after describing 1 of 3.");
	});

	it("stops describing all at the first failure, with the sentence and how many were done", async () => {
		const describe = mockDescribe();
		const jobs = deskJobsFor(`p-${randomUUID()}`, "b1");
		const done = jobs.describeAll(["i1", "i2", "i3"]);
		await flush();
		describe.pending[0]?.answer.resolve(describe.ok("One."));
		await flush();
		describe.pending[1]?.answer.resolve(describe.failed());
		await done;
		expect(describe.pending).toHaveLength(2);
		expect(jobs.getState().message).toBe(
			`${SENTENCES.unreachable} Described 1 of 3.`,
		);
	});
});

function renderActions(
	item: DeskItem,
	{
		reader = on,
		role = "editor",
		canEdit = true,
		doc = new Y.Doc(),
	}: {
		reader?: ProjectReaderState;
		role?: Role;
		canEdit?: boolean;
		doc?: Y.Doc;
	} = {},
) {
	const id = `p-${randomUUID()}`;
	const fetchMock = mockFetch({
		...signedIn,
		[`GET /api/projects/${id}/reader`]: { body: reader },
		[`POST /api/projects/${id}/reader/describe`]: {
			body: { description: "A lighthouse." },
		},
		[`POST /api/projects/${id}/reader/transcribe`]: {
			body: { transcriptItemId: "t1" },
		},
	});
	const store = createBoardStore(doc);
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	render(
		<MemoryRouter>
			<Providers queryClient={queryClient}>
				<ProjectProvider project={project(id)} role={role} userId="u1">
					<DeskContext.Provider
						value={{
							store,
							canEdit,
							focusId: null,
							clearFocus: () => {},
							boardId: "b1",
						}}
					>
						<ItemReaderActions item={item} />
					</DeskContext.Provider>
				</ProjectProvider>
			</Providers>
		</MemoryRouter>,
	);
	return { id, fetchMock };
}

function imageItem(extra: Partial<DeskItem> = {}): DeskItem {
	return {
		id: "i1",
		type: "image",
		x: 0,
		y: 0,
		w: 320,
		h: 240,
		order: 0,
		characterId: null,
		fileId: "f1",
		fileName: "lighthouse.png",
		mime: "image/png",
		...extra,
	} as DeskItem;
}

function audioItem(): DeskItem {
	return {
		id: "a1",
		type: "audio",
		x: 0,
		y: 0,
		w: 240,
		h: 264,
		order: 0,
		characterId: null,
		fileId: "f2",
		fileName: "memo.wav",
		mime: "audio/wav",
	};
}

describe("the selection actions", () => {
	it("offers Describe on a selected image and asks the server for it", async () => {
		const { id, fetchMock } = renderActions(imageItem());
		const user = userEvent.setup();
		await user.click(await screen.findByRole("button", { name: "Describe" }));
		await waitFor(() =>
			expect(
				fetchMock.mock.calls.some(([url]) =>
					String(url).endsWith(`/api/projects/${id}/reader/describe`),
				),
			).toBe(true),
		);
		const call = fetchMock.mock.calls.find(([url]) =>
			String(url).endsWith("/reader/describe"),
		);
		expect(JSON.parse(String(call?.[1]?.body))).toEqual({
			boardId: "b1",
			itemId: "i1",
		});
	});

	it("offers Describe again for an image the Reader described, without asking", async () => {
		const { fetchMock } = renderActions(
			imageItem({ description: "A lighthouse.", describedBy: "reader" }),
		);
		const user = userEvent.setup();
		await user.click(
			await screen.findByRole("button", { name: "Describe again" }),
		);
		expect(screen.queryByRole("dialog")).toBeNull();
		await waitFor(() =>
			expect(
				fetchMock.mock.calls.some(([url]) =>
					String(url).endsWith("/reader/describe"),
				),
			).toBe(true),
		);
	});

	it("asks before replacing a description the writer wrote", async () => {
		const { fetchMock } = renderActions(
			imageItem({ description: "My lighthouse.", describedBy: "writer" }),
		);
		const user = userEvent.setup();
		await user.click(
			await screen.findByRole("button", { name: "Describe again" }),
		);
		const dialog = await screen.findByRole("dialog");
		expect(dialog).toHaveTextContent("Replace your description?");
		await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
		expect(
			fetchMock.mock.calls.some(([url]) =>
				String(url).endsWith("/reader/describe"),
			),
		).toBe(false);
		await user.click(screen.getByRole("button", { name: "Describe again" }));
		await user.click(
			within(await screen.findByRole("dialog")).getByRole("button", {
				name: "Replace",
			}),
		);
		await waitFor(() =>
			expect(
				fetchMock.mock.calls.some(([url]) =>
					String(url).endsWith("/reader/describe"),
				),
			).toBe(true),
		);
	});

	it("does not offer Describe when the model cannot read images", async () => {
		renderActions(imageItem(), { reader: { ...on, images: false } });
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(screen.queryByRole("button", { name: /Describe/ })).toBeNull();
	});

	it("offers Transcribe on audio only when transcription is available", async () => {
		renderActions(audioItem(), { reader: { ...on, transcription: false } });
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(screen.queryByRole("button", { name: "Transcribe" })).toBeNull();
	});

	it("transcribes audio when transcription is available", async () => {
		const { fetchMock } = renderActions(audioItem(), {
			reader: { ...on, transcription: true },
		});
		const user = userEvent.setup();
		await user.click(await screen.findByRole("button", { name: "Transcribe" }));
		await waitFor(() =>
			expect(
				fetchMock.mock.calls.some(([url]) =>
					String(url).endsWith("/reader/transcribe"),
				),
			).toBe(true),
		);
	});

	it("offers nothing to viewers, or when the Reader is off", async () => {
		renderActions(imageItem(), {
			role: "viewer",
			reader: { ...on, canUse: false },
		});
		renderActions(imageItem(), {
			reader: { ...on, enabled: false, canUse: false },
		});
		renderActions(imageItem(), { canEdit: false });
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(screen.queryByRole("button", { name: /Describe/ })).toBeNull();
	});
});

// The Desk through the whole app, with the board document in memory.
function deskApp({
	reader = on,
	role = "editor",
	setup,
}: {
	reader?: ProjectReaderState;
	role?: Role;
	setup: (store: ReturnType<typeof createBoardStore>, doc: Y.Doc) => void;
}) {
	const id = `p-${randomUUID()}`;
	const doc = boardDoc("board.b1");
	const store = createBoardStore(doc);
	setup(store, doc);
	const describes: string[] = [];
	const fetchMock = mockFetch({
		...signedIn,
		[`GET /api/projects/${id}`]: { body: { project: project(id), role } },
		[`GET /api/projects/${id}/boards`]: {
			body: { boards: [{ id: "b1", name: "Desk", position: 0 }] },
		},
		[`GET /api/projects/${id}/characters`]: { body: { characters: [] } },
		[`GET /api/projects/${id}/reader`]: { body: reader },
		[`POST /api/projects/${id}/reader/describe`]: (init) => {
			const { itemId } = JSON.parse(String(init.body)) as { itemId: string };
			describes.push(itemId);
			describeOnServer(doc, itemId, `Described ${itemId}.`);
			return { body: { description: `Described ${itemId}.` } };
		},
	});
	renderAt(`/p/${id}/desk/b1`);
	return { id, doc, store, describes, fetchMock };
}

describe("descriptions in document view", () => {
	it("shows a description under its image with the glasses, and as its alternative text", async () => {
		let image = "";
		deskApp({
			setup: (store, doc) => {
				image = addImage(store);
				describeOnServer(doc, image, "A lighthouse at dusk.");
			},
		});
		const user = userEvent.setup();
		await user.click(await screen.findByRole("radio", { name: "Document" }));
		const page = screen.getByRole("list", { name: "Board items" });
		expect(
			within(page).getByRole("img", { name: "A lighthouse at dusk." }),
		).toBeInTheDocument();
		const field = within(page).getByRole("textbox", { name: "Description" });
		expect(field).toHaveValue("A lighthouse at dusk.");
		expect(
			within(page).getByRole("img", { name: "Described by the Reader" }),
		).toBeInTheDocument();
	});

	it("keeps the writer's edit as theirs, and drops the glasses", async () => {
		let image = "";
		const { store } = deskApp({
			setup: (store, doc) => {
				image = addImage(store);
				describeOnServer(doc, image, "A lighthouse.");
			},
		});
		const user = userEvent.setup();
		await user.click(await screen.findByRole("radio", { name: "Document" }));
		const field = screen.getByRole("textbox", { name: "Description" });
		await user.clear(field);
		await user.type(field, "The lighthouse at Kovalam.");
		expect(store.get(image)).toMatchObject({
			description: "The lighthouse at Kovalam.",
			describedBy: "writer",
		});
		expect(
			screen.queryByRole("img", { name: "Described by the Reader" }),
		).toBeNull();
	});

	it("shows a description to viewers without letting them edit it", async () => {
		deskApp({
			role: "viewer",
			reader: { ...on, canUse: false },
			setup: (store, doc) => describeOnServer(doc, addImage(store), "A cove."),
		});
		const user = userEvent.setup();
		await user.click(await screen.findByRole("radio", { name: "Document" }));
		expect(
			screen.getByRole("textbox", { name: "Description" }),
		).toHaveAttribute("readonly");
	});

	it("marks a note the Reader made with the glasses, and leaves its text in ink to edit", async () => {
		deskApp({
			setup: (store) => {
				store.add({
					type: "text",
					x: 0,
					y: 0,
					text: "Transcript of a memo.",
					source: "transcript",
				});
				store.add({ type: "text", x: 0, y: 200, text: "My own note." });
			},
		});
		const user = userEvent.setup();
		await user.click(await screen.findByRole("radio", { name: "Document" }));
		const marks = screen.getAllByRole("img", {
			name: "Transcribed by the Reader",
		});
		expect(marks).toHaveLength(1);
		const fields = screen.getAllByRole("textbox", { name: "Note" });
		expect(fields[0]).toHaveValue("Transcript of a memo.");
		expect(fields[0]).not.toHaveAttribute("readonly");
		expect(fields[0]?.className).not.toMatch(/pencil/);
	});
});

describe("describing a whole board", () => {
	it("offers Describe all images in the board's menu, shows progress in the board bar, and describes each", async () => {
		const { describes } = deskApp({
			setup: (store, doc) => {
				addImage(store, 0, "one.png");
				const described = addImage(store, 400, "two.png");
				describeOnServer(doc, described, "Already.");
				addImage(store, 800, "three.png");
			},
		});
		const user = userEvent.setup();
		await user.click(
			await screen.findByRole("button", { name: "Board options" }),
		);
		await user.click(
			await screen.findByRole("menuitem", { name: "Describe all images" }),
		);
		await waitFor(() => expect(describes).toHaveLength(2));
		expect(await screen.findByText("Described 2 images.")).toBeInTheDocument();
	});

	it("has no Describe all images when the model cannot read images", async () => {
		deskApp({
			reader: { ...on, images: false },
			setup: (store) => {
				addImage(store, 0, "one.png");
			},
		});
		await screen.findByRole("heading", { name: "Desk", level: 2 });
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(screen.queryByRole("button", { name: "Board options" })).toBeNull();
	});

	it("shows Describing 1 of 2 with a Stop button while it works", async () => {
		const describe = mockDescribe();
		const id = `p-${randomUUID()}`;
		const store = createBoardStore(boardDoc("board.b1"));
		addImage(store, 0, "one.png");
		addImage(store, 400, "two.png");
		const fallback = mockFetch({
			...signedIn,
			[`GET /api/projects/${id}`]: {
				body: { project: project(id), role: "owner" },
			},
			[`GET /api/projects/${id}/boards`]: {
				body: { boards: [{ id: "b1", name: "Desk", position: 0 }] },
			},
			[`GET /api/projects/${id}/characters`]: { body: { characters: [] } },
			[`GET /api/projects/${id}/reader`]: { body: on },
		});
		const fetchMock = vi.fn(
			async (input: RequestInfo | URL, init?: RequestInit) => {
				if (String(input).endsWith("/reader/describe")) {
					const answer = deferred<Response>();
					const signal = init?.signal;
					signal?.addEventListener("abort", () =>
						answer.reject(new DOMException("Aborted", "AbortError")),
					);
					describe.pending.push({ itemId: "", answer, signal });
					return answer.promise;
				}
				return fallback(input, init);
			},
		);
		vi.stubGlobal("fetch", fetchMock);
		renderAt(`/p/${id}/desk/b1`);
		const user = userEvent.setup();
		await user.click(
			await screen.findByRole("button", { name: "Board options" }),
		);
		await user.click(
			await screen.findByRole("menuitem", { name: "Describe all images" }),
		);
		expect(await screen.findByText("Describing 1 of 2")).toBeInTheDocument();
		fireEvent.click(screen.getByRole("button", { name: "Stop describing" }));
		expect(
			await screen.findByText("Stopped after describing 0 of 2."),
		).toBeInTheDocument();
		expect(describe.pending).toHaveLength(1);
		expect(describe.pending[0]?.signal?.aborted).toBe(true);
	});

	it("is not offered to viewers or when the Reader is off", async () => {
		deskApp({
			reader: { ...on, enabled: false, canUse: false },
			setup: (store) => addImage(store),
		});
		await screen.findByRole("radio", { name: "Document" });
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(screen.queryByRole("button", { name: "Board options" })).toBeNull();
	});
});
