import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
	finishedMoves,
	releaseTextHeights,
	resizeByKey,
	syncNodes,
} from "../src/features/desk/nodes";
import { createBoardStore } from "../src/features/desk/store";

const types = { text: true, image: true };

function board() {
	const store = createBoardStore(new Y.Doc());
	const note = store.add({ type: "text", x: 10, y: 20, text: "a" });
	const image = store.add({
		type: "image",
		x: 0,
		y: 200,
		w: 300,
		h: 150,
		fileId: "f",
		fileName: "a.png",
		mime: "image/png",
	});
	return { store, note, image };
}

describe("board nodes", () => {
	it("maps items to nodes with board geometry, leaving note heights to measurement", () => {
		const { store, note, image } = board();
		const nodes = syncNodes([], store.getItems(), types);
		expect(nodes.find((n) => n.id === note)).toMatchObject({
			type: "text",
			position: { x: 10, y: 20 },
			width: 240,
			height: undefined,
			// Lets React Flow show a new note before measuring it, so it can take focus at once.
			initialHeight: 40,
			selected: false,
		});
		expect(nodes.find((n) => n.id === image)).toMatchObject({
			type: "image",
			width: 300,
			height: 150,
		});
	});

	it("skips item types with no registered node", () => {
		const { store } = board();
		store.add({
			type: "link",
			x: 0,
			y: 0,
			url: "https://example.com",
			title: "example.com",
		});
		expect(syncNodes([], store.getItems(), types)).toHaveLength(2);
	});

	it("reuses node objects for unchanged items and keeps local selection", () => {
		const { store, note, image } = board();
		const first = syncNodes([], store.getItems(), types).map((n) =>
			n.id === note ? { ...n, selected: true } : n,
		);
		store.setGeometry([{ id: image, x: 50, y: 250 }]);
		const second = syncNodes(first, store.getItems(), types);
		expect(second.find((n) => n.id === note)).toBe(
			first.find((n) => n.id === note),
		);
		expect(second.find((n) => n.id === image)?.position).toEqual({
			x: 50,
			y: 250,
		});
	});

	it("keeps the local position of a node that is being dragged", () => {
		const { store, image } = board();
		const first = syncNodes([], store.getItems(), types).map((n) =>
			n.id === image ? { ...n, dragging: true, position: { x: 99, y: 99 } } : n,
		);
		store.setGeometry([{ id: image, x: 1, y: 1 }]);
		const second = syncNodes(first, store.getItems(), types);
		expect(second.find((n) => n.id === image)?.position).toEqual({
			x: 99,
			y: 99,
		});
	});

	it("selects only newly arrived items when asked", () => {
		const { store, note, image } = board();
		const first = syncNodes([], store.getItems(), types).map((n) =>
			n.id === note ? { ...n, selected: true } : n,
		);
		const second = syncNodes(first, store.getItems(), types, new Set([image]));
		expect(second.find((n) => n.id === note)?.selected).toBe(false);
		expect(second.find((n) => n.id === image)?.selected).toBe(true);
	});

	it("gives notes their measured height back after a resize", () => {
		const { store, note } = board();
		const resized = syncNodes([], store.getItems(), types).map((n) =>
			n.id === note ? { ...n, height: 120 } : n,
		);
		const released = releaseTextHeights(resized);
		expect(released.find((n) => n.id === note)?.height).toBeUndefined();
		expect(releaseTextHeights(released)).toBe(released);
	});

	it("reports moves only when a drag ends", () => {
		expect(
			finishedMoves([
				{
					id: "a",
					type: "position",
					position: { x: 1.4, y: 2.6 },
					dragging: true,
				},
				{
					id: "b",
					type: "position",
					position: { x: 5.2, y: 6 },
					dragging: false,
				},
				{ id: "c", type: "select" },
			]),
		).toEqual([{ id: "b", x: 5, y: 6 }]);
	});
});

describe("resizing from the keyboard", () => {
	const limits = { minWidth: 80, minHeight: 24, keepAspectRatio: false };

	it("grows with Right and Down and shrinks with Left and Up, 8 at a time", () => {
		const size = { w: 200, h: 100 };
		expect(resizeByKey(size, "ArrowRight", false, limits)).toEqual({
			w: 208,
			h: 100,
		});
		expect(resizeByKey(size, "ArrowDown", false, limits)).toEqual({
			w: 200,
			h: 108,
		});
		expect(resizeByKey(size, "ArrowLeft", false, limits)).toEqual({
			w: 192,
			h: 100,
		});
		expect(resizeByKey(size, "ArrowUp", false, limits)).toEqual({
			w: 200,
			h: 92,
		});
	});

	it("takes larger steps with Shift", () => {
		expect(resizeByKey({ w: 200, h: 100 }, "ArrowRight", true, limits)).toEqual(
			{ w: 232, h: 100 },
		);
	});

	it("stops at the item's smallest size", () => {
		expect(resizeByKey({ w: 84, h: 26 }, "ArrowLeft", false, limits)).toEqual({
			w: 80,
			h: 26,
		});
		expect(resizeByKey({ w: 84, h: 26 }, "ArrowUp", false, limits)).toEqual({
			w: 84,
			h: 24,
		});
	});

	it("keeps an image's proportions", () => {
		const image = { minWidth: 60, minHeight: 24, keepAspectRatio: true };
		expect(resizeByKey({ w: 300, h: 150 }, "ArrowRight", true, image)).toEqual({
			w: 332,
			h: 166,
		});
		expect(resizeByKey({ w: 300, h: 150 }, "ArrowUp", false, image)).toEqual({
			w: 284,
			h: 142,
		});
	});

	it("ignores other keys", () => {
		expect(resizeByKey({ w: 200, h: 100 }, "Enter", false, limits)).toBeNull();
	});
});
