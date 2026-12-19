import type { Role } from "@scene/shared";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { createBoardStore } from "../src/features/desk/store";
import { mockFetch, signedIn } from "./helpers";
import { currentLocation, renderAt } from "./render";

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

const monsoon = {
	id: "p1",
	name: "Monsoon",
	format: "film",
	createdAt: "",
	updatedAt: "",
};

const boards = [
	{ id: "b2", name: "Mood", position: 1 },
	{ id: "b1", name: "Desk", position: 0 },
	{ id: "b3", name: "The house", position: 2 },
];

function routes(role: Role, extra = {}) {
	return {
		...signedIn,
		"GET /api/projects/p1": { body: { project: monsoon, role } },
		"GET /api/projects/p1/boards": { body: { boards } },
		...extra,
	};
}

function rail() {
	return screen.getByRole("navigation", { name: "Boards" });
}

// Node's own localStorage shadows jsdom's and is unavailable without a storage file.
function memoryStorage(): Storage {
	const values = new Map<string, string>();
	return {
		get length() {
			return values.size;
		},
		clear: () => values.clear(),
		getItem: (key) => values.get(key) ?? null,
		key: (index) => [...values.keys()][index] ?? null,
		removeItem: (key) => {
			values.delete(key);
		},
		setItem: (key, value) => {
			values.set(key, String(value));
		},
	};
}

beforeEach(() => {
	docs.clear();
	vi.stubGlobal("localStorage", memoryStorage());
	// jsdom has no ResizeObserver; React Flow measures nodes with one.
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
});

describe("desk boards", () => {
	it("opens the first board and lists every board in position order", async () => {
		mockFetch(routes("editor"));
		renderAt("/p/p1/desk");
		await waitFor(() => expect(currentLocation()).toBe("/p/p1/desk/b1"));
		const links = within(rail()).getAllByRole("link");
		expect(links.map((link) => link.textContent)).toEqual([
			"Desk",
			"Mood",
			"The house",
		]);
		expect(within(rail()).getByRole("link", { name: "Desk" })).toHaveAttribute(
			"aria-current",
			"page",
		);
	});

	it("reopens the last board opened in this project", async () => {
		mockFetch(routes("editor"));
		const first = renderAt("/p/p1/desk/b3");
		await screen.findByRole("heading", { name: "The house" });
		first.unmount();
		renderAt("/p/p1/desk");
		await waitFor(() => expect(currentLocation()).toBe("/p/p1/desk/b3"));
	});

	it("falls back to the first board when the address names an unknown board", async () => {
		mockFetch(routes("editor"));
		renderAt("/p/p1/desk/missing");
		await waitFor(() => expect(currentLocation()).toBe("/p/p1/desk/b1"));
	});

	it("lets an editor create a board and opens it", async () => {
		const arjun = { id: "b4", name: "Arjun", position: 3 };
		let created = false;
		const fetchMock = mockFetch(
			routes("editor", {
				"GET /api/projects/p1/boards": () => ({
					body: { boards: created ? [...boards, arjun] : boards },
				}),
				"POST /api/projects/p1/boards": () => {
					created = true;
					return { status: 201, body: { board: arjun } };
				},
			}),
		);
		renderAt("/p/p1/desk/b1");
		const user = userEvent.setup();
		await user.click(await screen.findByRole("button", { name: "New board" }));
		await user.type(
			screen.getByRole("textbox", { name: "Board name" }),
			"Arjun{Enter}",
		);
		await waitFor(() => expect(currentLocation()).toBe("/p/p1/desk/b4"));
		const post = fetchMock.mock.calls.find(
			([, init]) => init?.method === "POST",
		);
		expect(JSON.parse(String(post?.[1]?.body))).toEqual({ name: "Arjun" });
	});

	it("renames a board", async () => {
		const fetchMock = mockFetch(
			routes("editor", {
				"PATCH /api/boards/b2": {
					body: { board: { id: "b2", name: "Mood of the film", position: 1 } },
				},
			}),
		);
		renderAt("/p/p1/desk/b1");
		const user = userEvent.setup();
		await user.click(
			await screen.findByRole("button", { name: "Rename Mood" }),
		);
		const input = screen.getByRole("textbox", { name: "Board name" });
		await user.clear(input);
		await user.type(input, "Mood of the film{Enter}");
		await waitFor(() =>
			expect(
				fetchMock.mock.calls.some(([, init]) => init?.method === "PATCH"),
			).toBe(true),
		);
		const patch = fetchMock.mock.calls.find(
			([, init]) => init?.method === "PATCH",
		);
		expect(JSON.parse(String(patch?.[1]?.body))).toEqual({
			name: "Mood of the film",
		});
	});

	it("gives focus back to what opened a board name field when it closes", async () => {
		mockFetch(
			routes("editor", {
				"PATCH /api/boards/b2": {
					body: { board: { id: "b2", name: "Mood board", position: 1 } },
				},
			}),
		);
		renderAt("/p/p1/desk/b1");
		const user = userEvent.setup();
		await user.click(await screen.findByRole("button", { name: "New board" }));
		await user.keyboard("{Escape}");
		// The button is drawn again in place of the field.
		await waitFor(() =>
			expect(screen.getByRole("button", { name: "New board" })).toHaveFocus(),
		);

		await user.click(screen.getByRole("button", { name: "Rename Mood" }));
		await user.keyboard("{Escape}");
		await waitFor(() =>
			expect(within(rail()).getByRole("link", { name: "Mood" })).toHaveFocus(),
		);

		await user.click(screen.getByRole("button", { name: "Rename Mood" }));
		await user.type(
			screen.getByRole("textbox", { name: "Board name" }),
			" board{Enter}",
		);
		await waitFor(() =>
			expect(within(rail()).getByRole("link", { name: /^Mood/ })).toHaveFocus(),
		);
	});

	it("reorders boards by swapping positions", async () => {
		const fetchMock = mockFetch(
			routes("editor", {
				"PATCH /api/boards/b2": {
					body: { board: { id: "b2", name: "Mood", position: 2 } },
				},
				"PATCH /api/boards/b3": {
					body: { board: { id: "b3", name: "The house", position: 1 } },
				},
			}),
		);
		renderAt("/p/p1/desk/b1");
		const user = userEvent.setup();
		await user.click(
			await screen.findByRole("button", { name: "Move Mood down" }),
		);
		await waitFor(() =>
			expect(
				fetchMock.mock.calls.filter(([, init]) => init?.method === "PATCH"),
			).toHaveLength(2),
		);
		const bodies = Object.fromEntries(
			fetchMock.mock.calls
				.filter(([, init]) => init?.method === "PATCH")
				.map(([url, init]) => [String(url), JSON.parse(String(init?.body))]),
		);
		expect(bodies).toEqual({
			"/api/boards/b2": { position: 2 },
			"/api/boards/b3": { position: 1 },
		});
	});

	it("deletes a board only after confirming", async () => {
		let deleted = false;
		const fetchMock = mockFetch(
			routes("editor", {
				"GET /api/projects/p1/boards": () => ({
					body: {
						boards: deleted ? boards.filter((b) => b.id !== "b2") : boards,
					},
				}),
				"DELETE /api/boards/b2": () => {
					deleted = true;
					return { status: 204 };
				},
			}),
		);
		renderAt("/p/p1/desk/b2");
		const user = userEvent.setup();
		await user.click(
			await screen.findByRole("button", { name: "Delete Mood" }),
		);
		const dialog = await screen.findByRole("dialog", { name: "Delete Mood?" });
		expect(
			fetchMock.mock.calls.some(([, init]) => init?.method === "DELETE"),
		).toBe(false);
		await user.click(
			within(dialog).getByRole("button", { name: "Delete board" }),
		);
		await waitFor(() =>
			expect(
				fetchMock.mock.calls.some(([, init]) => init?.method === "DELETE"),
			).toBe(true),
		);
		await waitFor(() => expect(currentLocation()).toBe("/p/p1/desk/b1"));
	});

	it("collapses the board list to a slim rail and remembers it on this device", async () => {
		mockFetch(routes("editor"));
		const first = renderAt("/p/p1/desk/b1");
		const user = userEvent.setup();
		await user.click(
			await screen.findByRole("button", { name: "Hide boards" }),
		);
		expect(screen.queryByRole("navigation", { name: "Boards" })).toBeNull();
		first.unmount();
		const second = renderAt("/p/p1/desk/b1");
		await user.click(
			await screen.findByRole("button", { name: "Show boards" }),
		);
		expect(rail()).toBeInTheDocument();
		second.unmount();
		renderAt("/p/p1/desk/b1");
		expect(await screen.findByRole("navigation", { name: "Boards" })).toBe(
			rail(),
		);
	});

	it("marks the current board in the list", async () => {
		mockFetch(routes("editor"));
		renderAt("/p/p1/desk/b2");
		const nav = await screen.findByRole("navigation", { name: "Boards" });
		const current = await within(nav).findByRole("link", { name: "Mood" });
		await waitFor(() =>
			expect(current).toHaveClass("bg-mark-tint", "shadow-mark-edge"),
		);
		expect(within(rail()).getByRole("link", { name: "Desk" })).not.toHaveClass(
			"bg-mark-tint",
		);
	});

	it("moves the current board's mark at once, without a fade between two boards", async () => {
		mockFetch(routes("editor"));
		renderAt("/p/p1/desk/b2");
		const nav = await screen.findByRole("navigation", { name: "Boards" });
		for (const link of await within(nav).findAllByRole("link"))
			expect(link.className).not.toMatch(/(^|\s)transition-colors/);
	});

	it("says how to start on an empty board, until the first thing is on it", async () => {
		mockFetch(routes("editor"));
		renderAt("/p/p1/desk/b1");
		const hint = await screen.findByText(/Double-click to write a note/);
		const store = createBoardStore(boardDoc("board.b1"));
		store.add({ type: "text", x: 0, y: 0, text: "First" });
		await waitFor(() => expect(hint).not.toBeInTheDocument());
	});

	it("offers the board tools to editors with a letter for each", async () => {
		mockFetch(routes("editor"));
		renderAt("/p/p1/desk/b1");
		const tools = await screen.findByRole("toolbar", { name: "Board tools" });
		for (const name of [
			"Select",
			"Text",
			"Draw",
			"Arrow",
			"Character",
			"Upload",
		])
			expect(within(tools).getByRole("button", { name })).toBeInTheDocument();
		const user = userEvent.setup();
		await user.keyboard("d");
		expect(within(tools).getByRole("button", { name: "Draw" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		expect(screen.getByRole("group", { name: "Colour" })).toBeInTheDocument();
		await user.keyboard("v");
		expect(screen.queryByRole("group", { name: "Colour" })).toBeNull();
	});

	it("gives viewers the list without any board controls", async () => {
		mockFetch(routes("viewer"));
		renderAt("/p/p1/desk/b1");
		await screen.findByRole("heading", { name: "Desk" });
		expect(screen.queryByRole("button", { name: "New board" })).toBeNull();
		expect(screen.queryByRole("button", { name: "Rename Mood" })).toBeNull();
		expect(screen.queryByRole("button", { name: "Delete Mood" })).toBeNull();
	});
});

describe("document view", () => {
	function seed() {
		const store = createBoardStore(boardDoc("board.b1"));
		const late = store.add({ type: "text", x: 0, y: 500, text: "Later" });
		const early = store.add({ type: "text", x: 0, y: 0, text: "First" });
		store.add({
			type: "link",
			x: 0,
			y: 200,
			url: "https://example.com/house",
			title: "example.com",
		});
		return { store, late, early };
	}

	it("shows items in order, edits the same text, and reorders", async () => {
		const { store, early } = seed();
		mockFetch(routes("editor"));
		renderAt("/p/p1/desk/b1");
		const user = userEvent.setup();
		await user.click(await screen.findByRole("radio", { name: "Document" }));
		const page = screen.getByRole("list", { name: "Board items" });
		const entries = within(page).getAllByRole("listitem");
		expect(entries).toHaveLength(3);
		expect(within(entries[0] as HTMLElement).getByRole("textbox")).toHaveValue(
			"First",
		);
		const link = within(entries[1] as HTMLElement).getByRole("link", {
			name: /example\.com/,
		});
		expect(link).toHaveAttribute("href", "https://example.com/house");
		expect(link).toHaveAttribute("target", "_blank");
		expect(link).toHaveAttribute("rel", "noopener noreferrer");

		await user.type(
			within(entries[0] as HTMLElement).getByRole("textbox"),
			" light",
		);
		const edited = store.get(early);
		expect(edited?.type === "text" && edited.text.toString()).toBe(
			"First light",
		);

		await user.click(
			within(entries[0] as HTMLElement).getByRole("button", {
				name: "Move down",
			}),
		);
		await waitFor(() =>
			expect(store.getItems().map((item) => item.id)[1]).toBe(early),
		);
		const reordered = within(page).getAllByRole("listitem");
		expect(
			within(reordered[1] as HTMLElement).getByRole("textbox"),
		).toHaveValue("First light");
	});

	it("is read-only for viewers", async () => {
		seed();
		mockFetch(routes("viewer"));
		renderAt("/p/p1/desk/b1");
		const user = userEvent.setup();
		await user.click(await screen.findByRole("radio", { name: "Document" }));
		const page = screen.getByRole("list", { name: "Board items" });
		for (const box of within(page).getAllByRole("textbox")) {
			expect(box).toHaveAttribute("readonly");
		}
		expect(
			within(page).queryByRole("button", { name: "Move down" }),
		).toBeNull();
	});
});
