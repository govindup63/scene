import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { documentEntries } from "../src/features/characters/sections";
import {
	ARROW_GAP,
	arrowBounds,
	borderPoint,
	itemAt,
	resolveArrow,
} from "../src/features/desk/arrows";
import { deskNodeTypes } from "../src/features/desk/items/registry";
import { layoutArrows, syncNodes } from "../src/features/desk/nodes";
import {
	type BoardStore,
	createBoardStore,
	type DeskItem,
} from "../src/features/desk/store";

const box = { x: 0, y: 0, w: 100, h: 50 };

function setup() {
	const doc = new Y.Doc();
	return { doc, store: createBoardStore(doc) };
}

function connect(a: Y.Doc, b: Y.Doc) {
	a.on("update", (update: Uint8Array, origin: unknown) => {
		if (origin !== "remote") Y.applyUpdate(b, update, "remote");
	});
	b.on("update", (update: Uint8Array, origin: unknown) => {
		if (origin !== "remote") Y.applyUpdate(a, update, "remote");
	});
}

function image(store: BoardStore, x: number, y: number) {
	return store.add({
		type: "image",
		x,
		y,
		w: 100,
		h: 50,
		fileId: "f",
		fileName: "a.png",
		mime: "image/png",
	});
}

function arrowOf(item: DeskItem | undefined) {
	if (item?.type !== "arrow") throw new Error("not an arrow");
	return item;
}

describe("arrow geometry", () => {
	it("puts an end on the item's border, a small gap out, towards the other end", () => {
		// Centre is (50, 25).
		expect(borderPoint(box, { x: 500, y: 25 })).toEqual({
			x: 100 + ARROW_GAP,
			y: 25,
		});
		expect(borderPoint(box, { x: -500, y: 25 })).toEqual({
			x: -ARROW_GAP,
			y: 25,
		});
		expect(borderPoint(box, { x: 50, y: -500 })).toEqual({
			x: 50,
			y: -ARROW_GAP,
		});
		expect(borderPoint(box, { x: 50, y: 500 })).toEqual({
			x: 50,
			y: 50 + ARROW_GAP,
		});
	});

	it("crosses the side the line actually leaves by on a diagonal", () => {
		// Towards the lower right at 45 degrees the line leaves through the bottom edge (y = 50),
		// 25 to the right of the centre.
		const point = borderPoint(box, { x: 250, y: 225 });
		const gap = ARROW_GAP / Math.SQRT2;
		expect(point.x).toBeCloseTo(75 + gap);
		expect(point.y).toBeCloseTo(50 + gap);
	});

	it("joins two items border to border, and leaves free ends where they are", () => {
		const rects = new Map([
			["a", { x: 0, y: 0, w: 100, h: 50 }],
			["b", { x: 300, y: 0, w: 100, h: 50 }],
		]);
		const rectOf = (id: string) => rects.get(id);
		expect(
			resolveArrow(
				{ itemId: "a", x: 0, y: 0 },
				{ itemId: "b", x: 0, y: 0 },
				rectOf,
			),
		).toEqual({
			from: { x: 100 + ARROW_GAP, y: 25 },
			to: { x: 300 - ARROW_GAP, y: 25 },
		});
		expect(
			resolveArrow(
				{ itemId: null, x: 10, y: 400 },
				{ itemId: null, x: 90, y: 420 },
				rectOf,
			),
		).toEqual({ from: { x: 10, y: 400 }, to: { x: 90, y: 420 } });
		expect(
			resolveArrow(
				{ itemId: "a", x: 0, y: 0 },
				{ itemId: null, x: 50, y: 300 },
				rectOf,
			),
		).toEqual({ from: { x: 50, y: 50 + ARROW_GAP }, to: { x: 50, y: 300 } });
	});

	it("uses the stored point for an end whose item is not there", () => {
		expect(
			resolveArrow(
				{ itemId: "gone", x: 5, y: 6 },
				{ itemId: null, x: 50, y: 60 },
				() => undefined,
			),
		).toEqual({ from: { x: 5, y: 6 }, to: { x: 50, y: 60 } });
	});

	it("bounds both ends with room for the arrowhead", () => {
		const bounds = arrowBounds({ x: 10, y: 40 }, { x: 110, y: 40 });
		expect(bounds.x).toBeLessThan(10);
		expect(bounds.y).toBeLessThan(40);
		expect(bounds.x + bounds.w).toBeGreaterThan(110);
		expect(bounds.y + bounds.h).toBeGreaterThan(40);
	});

	it("finds the smallest item under a point, or none", () => {
		const rects = new Map([
			["frame", { x: 0, y: 0, w: 500, h: 500 }],
			["note", { x: 100, y: 100, w: 100, h: 40 }],
		]);
		expect(itemAt({ x: 120, y: 110 }, rects)).toBe("note");
		expect(itemAt({ x: 400, y: 400 }, rects)).toBe("frame");
		expect(itemAt({ x: 900, y: 900 }, rects)).toBeNull();
		expect(itemAt({ x: 120, y: 110 }, rects, "note")).toBe("frame");
	});
});

describe("arrows in the board store", () => {
	it("creates a free arrow with the data-model keys and its bounding box", () => {
		const { doc, store } = setup();
		const id = store.add({
			type: "arrow",
			from: { itemId: null, x: 10, y: 20 },
			to: { itemId: null, x: 200, y: 120 },
			color: "#2f5f8a",
		});
		const raw = doc.getMap<Y.Map<unknown>>("items").get(id);
		expect(raw?.get("type")).toBe("arrow");
		expect(raw?.get("from")).toEqual({ itemId: null, x: 10, y: 20 });
		expect(raw?.get("to")).toEqual({ itemId: null, x: 200, y: 120 });
		expect(raw?.get("color")).toBe("#2f5f8a");
		expect(raw?.get("characterId")).toBeNull();
		const arrow = arrowOf(store.get(id));
		expect(arrow).toMatchObject(
			arrowBounds({ x: 10, y: 20 }, { x: 200, y: 120 }),
		);
		expect(arrow.from).toEqual({ itemId: null, x: 10, y: 20 });
	});

	it("creates an arrow attached to two items", () => {
		const { store } = setup();
		const a = image(store, 0, 0);
		const b = image(store, 300, 0);
		const id = store.add({
			type: "arrow",
			from: { itemId: a, x: 108, y: 25 },
			to: { itemId: b, x: 292, y: 25 },
			color: "#1d1b18",
		});
		const arrow = arrowOf(store.get(id));
		expect(arrow.from.itemId).toBe(a);
		expect(arrow.to.itemId).toBe(b);
	});

	it("keeps an attached end's last known position up to date when its item moves", () => {
		const { store } = setup();
		const a = image(store, 0, 0);
		const b = image(store, 300, 0);
		const id = store.add({
			type: "arrow",
			from: { itemId: a, x: 108, y: 25 },
			to: { itemId: b, x: 292, y: 25 },
			color: "#1d1b18",
		});
		store.setGeometry([{ id: b, x: 0, y: 400 }]);
		const arrow = arrowOf(store.get(id));
		expect(arrow.to).toEqual({ itemId: b, x: 50, y: 400 - ARROW_GAP });
		expect(arrow.from).toEqual({ itemId: a, x: 50, y: 50 + ARROW_GAP });
		expect(arrow).toMatchObject(arrowBounds(arrow.from, arrow.to));
	});

	it("moves a free arrow as a whole", () => {
		const { store } = setup();
		const id = store.add({
			type: "arrow",
			from: { itemId: null, x: 0, y: 0 },
			to: { itemId: null, x: 100, y: 0 },
			color: "#1d1b18",
		});
		const before = arrowOf(store.get(id));
		store.setGeometry([{ id, x: before.x + 30, y: before.y + 40 }]);
		const after = arrowOf(store.get(id));
		expect(after.from).toEqual({ itemId: null, x: 30, y: 40 });
		expect(after.to).toEqual({ itemId: null, x: 130, y: 40 });
	});

	it("re-attaches and frees an end, each as one undo step", () => {
		const { store } = setup();
		const a = image(store, 0, 0);
		const id = store.add({
			type: "arrow",
			from: { itemId: null, x: 0, y: 300 },
			to: { itemId: null, x: 200, y: 300 },
			color: "#1d1b18",
		});
		store.setArrowEnd(id, "to", { itemId: a, x: 50, y: 58 });
		expect(arrowOf(store.get(id)).to).toEqual({ itemId: a, x: 50, y: 58 });
		expect(arrowOf(store.get(id))).toMatchObject(
			arrowBounds({ x: 0, y: 300 }, { x: 50, y: 58 }),
		);
		store.setArrowEnd(id, "to", { itemId: null, x: 400, y: 400 });
		expect(arrowOf(store.get(id)).to).toEqual({
			itemId: null,
			x: 400,
			y: 400,
		});
		store.undoManager.undo();
		expect(arrowOf(store.get(id)).to.itemId).toBe(a);
		store.undoManager.undo();
		expect(arrowOf(store.get(id)).to).toEqual({
			itemId: null,
			x: 200,
			y: 300,
		});
	});

	it("leaves the arrow with a free end where the deleted item's border was", () => {
		const { store } = setup();
		const a = image(store, 0, 0);
		const b = image(store, 300, 0);
		const id = store.add({
			type: "arrow",
			from: { itemId: a, x: 108, y: 25 },
			to: { itemId: b, x: 292, y: 25 },
			color: "#1d1b18",
		});
		// On screen `b` is taller than its stored height; the end is freed where it was drawn.
		store.remove([b], (itemId) =>
			itemId === b ? { x: 300, y: 0, w: 100, h: 250 } : undefined,
		);
		expect(store.get(b)).toBeUndefined();
		const arrow = arrowOf(store.get(id));
		expect(arrow.to.itemId).toBeNull();
		expect(arrow.to.x).toBeGreaterThan(300 - ARROW_GAP);
		expect(arrow.to.x).toBeLessThan(300);
		// Lower than the stored rectangle's centre line: the live rectangle was used.
		expect(arrow.to.y).toBeGreaterThan(50);
		expect(arrow.from.itemId).toBe(a);
		store.undoManager.undo();
		expect(store.get(b)).toBeDefined();
		expect(arrowOf(store.get(id)).to.itemId).toBe(b);
	});

	it("frees ends attached to a removed character frame", () => {
		const { store } = setup();
		const frame = store.add({
			type: "character",
			x: 0,
			y: 0,
			characterRef: "c1",
		});
		const id = store.add({
			type: "arrow",
			from: { itemId: null, x: 900, y: 100 },
			to: { itemId: frame, x: 488, y: 100 },
			color: "#1d1b18",
		});
		store.remove([frame]);
		expect(arrowOf(store.get(id)).to.itemId).toBeNull();
	});

	it("shows an end attached to an item that is not on the board as free", () => {
		const a = setup();
		const b = setup();
		connect(a.doc, b.doc);
		const item = image(a.store, 0, 0);
		// One person deletes the item while another, not yet seeing that, attaches an arrow.
		const id = a.store.add({
			type: "arrow",
			from: { itemId: item, x: 108, y: 25 },
			to: { itemId: null, x: 300, y: 25 },
			color: "#1d1b18",
		});
		b.doc.getMap("items").delete(item);
		expect(arrowOf(b.store.get(id)).from).toEqual({
			itemId: null,
			x: 108,
			y: 25,
		});
		expect(arrowOf(a.store.get(id)).from.itemId).toBeNull();
	});

	it("never gives an arrow to a character, and a frame does not carry it", () => {
		const { store } = setup();
		const frame = store.add({
			type: "character",
			x: 0,
			y: 0,
			characterRef: "c1",
		});
		const id = store.add({
			type: "arrow",
			from: { itemId: null, x: 50, y: 50 },
			to: { itemId: null, x: 150, y: 50 },
			color: "#1d1b18",
		});
		expect(arrowOf(store.get(id)).characterId).toBeNull();
		store.setGeometry([{ id: frame, x: 100, y: 100, w: 600, h: 500 }]);
		const arrow = arrowOf(store.get(id));
		expect(arrow.characterId).toBeNull();
		expect(arrow.from).toEqual({ itemId: null, x: 50, y: 50 });
	});

	it("duplicates an arrow beside the original with both ends free", () => {
		const { store } = setup();
		const a = image(store, 0, 0);
		const id = store.add({
			type: "arrow",
			from: { itemId: a, x: 108, y: 25 },
			to: { itemId: null, x: 300, y: 25 },
			color: "#1d1b18",
		});
		const [copy] = store.duplicate([id]);
		const arrow = arrowOf(store.get(copy as string));
		expect(arrow.from).toEqual({ itemId: null, x: 132, y: 49 });
		expect(arrow.to).toEqual({ itemId: null, x: 324, y: 49 });
		expect(arrow).toMatchObject(arrowBounds(arrow.from, arrow.to));
	});

	it("recolours an arrow", () => {
		const { store } = setup();
		const id = store.add({
			type: "arrow",
			from: { itemId: null, x: 0, y: 0 },
			to: { itemId: null, x: 100, y: 0 },
			color: "#1d1b18",
		});
		store.update(id, { color: "#8c3b2b" });
		expect(arrowOf(store.get(id)).color).toBe("#8c3b2b");
	});

	it("leaves arrows out of the document view", () => {
		const { store } = setup();
		const item = image(store, 0, 0);
		store.add({
			type: "arrow",
			from: { itemId: item, x: 108, y: 25 },
			to: { itemId: null, x: 300, y: 25 },
			color: "#1d1b18",
		});
		expect(
			documentEntries(store.getItems()).map((entry) => entry.item.id),
		).toEqual([item]);
	});

	it("leaves arrows out of document moves", () => {
		const { store } = setup();
		const first = image(store, 0, 0);
		store.add({
			type: "arrow",
			from: { itemId: null, x: 0, y: 100 },
			to: { itemId: null, x: 100, y: 100 },
			color: "#1d1b18",
		});
		const second = image(store, 0, 200);
		expect(store.moveInDocument(second, "up")).toBe(true);
		const order = store
			.getItems()
			.filter((item) => item.type !== "arrow")
			.map((item) => item.id);
		expect(order).toEqual([second, first]);
	});
});

describe("arrow nodes", () => {
	function board() {
		const { store } = setup();
		const a = image(store, 0, 0);
		const b = image(store, 300, 0);
		const id = store.add({
			type: "arrow",
			from: { itemId: a, x: 108, y: 25 },
			to: { itemId: b, x: 292, y: 25 },
			color: "#1d1b18",
		});
		return { store, a, b, id };
	}

	it("follows an item while it is being dragged, before anything is stored", () => {
		const { store, b, id } = board();
		const nodes = layoutArrows(syncNodes([], store.getItems(), deskNodeTypes));
		const moved = layoutArrows(
			nodes.map((node) =>
				node.id === b
					? { ...node, position: { x: 0, y: 400 }, dragging: true }
					: node,
			),
		);
		const arrow = moved.find((node) => node.id === id);
		const ends = {
			from: { x: 50, y: 50 + ARROW_GAP },
			to: { x: 50, y: 400 - ARROW_GAP },
		};
		expect(arrow?.data.ends).toEqual(ends);
		const bounds = arrowBounds(ends.from, ends.to);
		expect(arrow?.position).toEqual({ x: bounds.x, y: bounds.y });
		expect(arrow?.width).toBe(bounds.w);
		expect(arrow?.height).toBe(bounds.h);
	});

	it("uses a note's measured height", () => {
		const { store } = setup();
		const note = store.add({ type: "text", x: 0, y: 0, text: "a" });
		const id = store.add({
			type: "arrow",
			from: { itemId: note, x: 120, y: 48 },
			to: { itemId: null, x: 120, y: 500 },
			color: "#1d1b18",
		});
		const nodes = syncNodes([], store.getItems(), deskNodeTypes).map((node) =>
			node.id === note
				? { ...node, measured: { width: 240, height: 200 } }
				: node,
		);
		const arrow = layoutArrows(nodes).find((node) => node.id === id);
		expect(arrow?.data.ends?.from).toEqual({ x: 120, y: 200 + ARROW_GAP });
	});

	it("moves a free arrow with its node while it is dragged", () => {
		const { store } = setup();
		const id = store.add({
			type: "arrow",
			from: { itemId: null, x: 0, y: 0 },
			to: { itemId: null, x: 100, y: 0 },
			color: "#1d1b18",
		});
		const nodes = layoutArrows(syncNodes([], store.getItems(), deskNodeTypes));
		const node = nodes.find((n) => n.id === id);
		if (!node) throw new Error("no arrow node");
		const dragged = layoutArrows([
			{
				...node,
				position: { x: node.position.x + 10, y: node.position.y + 20 },
				dragging: true,
			},
		]);
		expect(dragged[0]?.data.ends).toEqual({
			from: { x: 10, y: 20 },
			to: { x: 110, y: 20 },
		});
	});

	it("lets only an arrow with both ends free be dragged", () => {
		const { store, id } = board();
		const free = store.add({
			type: "arrow",
			from: { itemId: null, x: 0, y: 300 },
			to: { itemId: null, x: 100, y: 300 },
			color: "#1d1b18",
		});
		const nodes = syncNodes([], store.getItems(), deskNodeTypes);
		expect(nodes.find((node) => node.id === id)?.draggable).toBe(false);
		expect(nodes.find((node) => node.id === free)?.draggable).toBeUndefined();
	});

	it("returns the same nodes when nothing moved", () => {
		const { store } = board();
		const nodes = layoutArrows(syncNodes([], store.getItems(), deskNodeTypes));
		expect(layoutArrows(nodes)).toBe(nodes);
	});
});
