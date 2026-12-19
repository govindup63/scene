import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { ScriptRename } from "../src/features/characters/frame";
import { MarginList, MarginPanel } from "../src/features/characters/margin";
import { marginEntries } from "../src/features/characters/summary";
import { createBoardStore } from "../src/features/desk/store";

function arjunBoard() {
	const store = createBoardStore(new Y.Doc());
	const frameId = store.add({
		type: "character",
		characterRef: "c-arjun",
		x: 0,
		y: 0,
		w: 600,
		h: 400,
	});
	store.add({ type: "text", x: 20, y: 20, text: "Wants to leave the village" });
	store.add({ type: "text", x: 20, y: 120, text: "   " });
	store.add({
		type: "image",
		x: 200,
		y: 100,
		w: 200,
		h: 150,
		fileId: "f-face",
		fileName: "face.jpg",
		mime: "image/jpeg",
	});
	// Not his: outside the frame.
	store.add({ type: "text", x: 900, y: 20, text: "Rain all week" });
	return { store, frameId };
}

const characters = [
	{ id: "c-arjun", name: "Arjun", boardId: "b1" },
	{ id: "c-ravi", name: "Ravi", boardId: "b1" },
];

describe("marginEntries", () => {
	it("lists each speaker in the scene with notes and images for known characters", () => {
		const { store, frameId } = arjunBoard();
		const entries = marginEntries(
			["ARJUN", "MEERA"],
			characters,
			new Map([["b1", store.getItems()]]),
		);
		expect(entries).toEqual([
			{
				name: "ARJUN",
				character: characters[0],
				boardId: "b1",
				frameId,
				loading: false,
				notes: ["Wants to leave the village"],
				images: [
					expect.objectContaining({ fileId: "f-face", fileName: "face.jpg" }),
				],
			},
			{
				name: "MEERA",
				character: null,
				boardId: null,
				frameId: null,
				loading: false,
				notes: [],
				images: [],
			},
		]);
	});

	it("marks a known character as loading until their board has been read", () => {
		const [entry] = marginEntries(["ARJUN"], characters, new Map());
		expect(entry).toMatchObject({ name: "ARJUN", loading: true, notes: [] });
	});

	it("matches names however the character was typed", () => {
		const { store } = arjunBoard();
		const [entry] = marginEntries(
			["ARJUN"],
			[{ id: "c-arjun", name: "  arjun ", boardId: "b1" }],
			new Map([["b1", store.getItems()]]),
		);
		expect(entry?.character?.id).toBe("c-arjun");
	});
});

describe("MarginList", () => {
	it("shows notes, images, a link to the frame, and a create action for unknown names", () => {
		const { store, frameId } = arjunBoard();
		const entries = marginEntries(
			["ARJUN", "MEERA"],
			characters,
			new Map([["b1", store.getItems()]]),
		);
		const onCreate = vi.fn();
		render(
			<MemoryRouter>
				<MarginList
					projectId="p1"
					entries={entries}
					canEdit
					creating={null}
					onCreate={onCreate}
				/>
			</MemoryRouter>,
		);
		const arjun = screen.getByRole("region", { name: "ARJUN" });
		expect(
			within(arjun).getByText("Wants to leave the village"),
		).toBeInTheDocument();
		expect(within(arjun).queryByText("Rain all week")).toBeNull();
		expect(
			within(arjun).getByRole("img", { name: "face.jpg" }),
		).toHaveAttribute("src", "/api/files/f-face");
		expect(
			within(arjun).getByRole("link", { name: "Open ARJUN on the Desk" }),
		).toHaveAttribute("href", `/p/p1/desk/b1?focus=${frameId}`);

		const meera = screen.getByRole("region", { name: "MEERA" });
		within(meera).getByRole("button", { name: "Create character" }).click();
		expect(onCreate).toHaveBeenCalledWith("MEERA");
	});

	it("says when nobody speaks in the scene", () => {
		render(
			<MemoryRouter>
				<MarginList
					projectId="p1"
					entries={[]}
					canEdit
					creating={null}
					onCreate={() => {}}
				/>
			</MemoryRouter>,
		);
		expect(screen.getByText(/Nobody speaks in this scene/)).toBeInTheDocument();
	});
});

describe("MarginPanel", () => {
	it("sits beside the page with no close button when docked", () => {
		render(
			<MarginPanel drawer={false} onClose={() => {}}>
				<p>Inside</p>
			</MarginPanel>,
		);
		const panel = screen.getByRole("complementary", { name: "Margin" });
		expect(panel).toHaveAttribute("data-drawer", "false");
		expect(
			within(panel).queryByRole("button", { name: "Close margin" }),
		).toBeNull();
	});

	it("lies over the canvas as a drawer that a button or Escape dismisses", () => {
		const onClose = vi.fn();
		render(
			<MarginPanel drawer onClose={onClose}>
				<p>Inside</p>
			</MarginPanel>,
		);
		const panel = screen.getByRole("complementary", { name: "Margin" });
		expect(panel).toHaveAttribute("data-drawer", "true");
		fireEvent.click(
			within(panel).getByRole("button", { name: "Close margin" }),
		);
		expect(onClose).toHaveBeenCalledTimes(1);
		fireEvent.keyDown(document, { key: "Escape" });
		expect(onClose).toHaveBeenCalledTimes(2);
	});

	it("slides in from the side as a panel does, docked or as a drawer", () => {
		const { rerender } = render(
			<MarginPanel drawer onClose={() => {}}>
				<p>Inside</p>
			</MarginPanel>,
		);
		const panel = screen.getByRole("complementary", { name: "Margin" });
		expect(panel).toHaveClass("animate-panel-in");
		expect(panel).not.toHaveClass("animate-fade-in");
		rerender(
			<MarginPanel drawer={false} onClose={() => {}}>
				<p>Inside</p>
			</MarginPanel>,
		);
		expect(panel).toHaveClass("animate-panel-in");
	});
});

describe("loading states", () => {
	it("shows still note shapes for a character whose board is still being read", () => {
		const [entry] = marginEntries(["ARJUN"], characters, new Map());
		render(
			<MemoryRouter>
				<MarginList
					projectId="p1"
					entries={entry ? [entry] : []}
					canEdit
					creating={null}
					onCreate={() => {}}
				/>
			</MemoryRouter>,
		);
		const arjun = screen.getByRole("region", { name: "ARJUN" });
		const loading = within(arjun).getByRole("status", {
			name: "Loading notes",
		});
		expect(loading.querySelectorAll("[aria-hidden='true']").length).toBe(2);
		expect(screen.queryByText(/Loading…/)).not.toBeInTheDocument();
	});

	it("shows a still line, not text, while a rename opens the script", () => {
		render(
			<ScriptRename projectId="p1" from="ARJUN" to="ARUN" onDone={() => {}} />,
		);
		const opening = screen.getByRole("status", { name: "Opening the script" });
		expect(opening.querySelector("[aria-hidden='true']")).not.toBeNull();
		expect(screen.queryByText(/…/)).not.toBeInTheDocument();
	});
});
