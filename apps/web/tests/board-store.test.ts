import { describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import {
	type BoardStore,
	createBoardStore,
	type DeskItem,
	readingOrder,
} from "../src/features/desk/store";

function setup() {
	const doc = new Y.Doc();
	const store = createBoardStore(doc);
	return { doc, store };
}

function connect(a: Y.Doc, b: Y.Doc) {
	a.on("update", (update: Uint8Array, origin: unknown) => {
		if (origin !== "remote") Y.applyUpdate(b, update, "remote");
	});
	b.on("update", (update: Uint8Array, origin: unknown) => {
		if (origin !== "remote") Y.applyUpdate(a, update, "remote");
	});
}

function addText(store: BoardStore, x: number, y: number, text = "") {
	return store.add({ type: "text", x, y, text });
}

function textOf(item: DeskItem | undefined): string {
	if (item?.type !== "text") throw new Error("not a text item");
	return item.text.toString();
}

function documentOrder(store: BoardStore) {
	return store.getItems().map((item) => item.id);
}

describe("board store", () => {
	it("adds a text item with a Y.Text, a null characterId, and the data-model keys", () => {
		const { doc, store } = setup();
		const id = addText(store, 40, 80, "Rain on tin");
		const raw = doc.getMap<Y.Map<unknown>>("items").get(id);
		expect(raw).toBeInstanceOf(Y.Map);
		expect(raw?.get("text")).toBeInstanceOf(Y.Text);
		expect(raw?.get("type")).toBe("text");
		expect(raw?.get("characterId")).toBeNull();
		expect(raw?.get("x")).toBe(40);
		expect(raw?.get("y")).toBe(80);
		expect(typeof raw?.get("w")).toBe("number");
		expect(typeof raw?.get("h")).toBe("number");
		expect(typeof raw?.get("order")).toBe("number");
		expect(textOf(store.get(id))).toBe("Rain on tin");
	});

	it("adds file, link, and drawing items with their own keys", () => {
		const { doc, store } = setup();
		const image = store.add({
			type: "image",
			x: 0,
			y: 0,
			w: 300,
			h: 200,
			fileId: "f1",
			fileName: "house.png",
			mime: "image/png",
		});
		const link = store.add({
			type: "link",
			x: 0,
			y: 300,
			url: "https://example.com/a",
			title: "example.com",
		});
		const drawing = store.add({
			type: "drawing",
			x: 10,
			y: 500,
			w: 50,
			h: 40,
			points: [
				[1, 2, 0.5],
				[3, 4, 0.5],
			],
			color: "#1d1b18",
		});
		const items = doc.getMap<Y.Map<unknown>>("items");
		expect(items.get(image)?.toJSON()).toMatchObject({
			type: "image",
			fileId: "f1",
			fileName: "house.png",
			mime: "image/png",
			characterId: null,
		});
		expect(items.get(link)?.toJSON()).toMatchObject({
			type: "link",
			url: "https://example.com/a",
			title: "example.com",
		});
		expect(items.get(drawing)?.toJSON()).toMatchObject({
			type: "drawing",
			points: [
				[1, 2, 0.5],
				[3, 4, 0.5],
			],
			color: "#1d1b18",
		});
	});

	it("writes each action in one transaction, so one undo reverts it", () => {
		const { doc, store } = setup();
		const transactions = vi.fn();
		doc.on("afterTransaction", transactions);
		const a = addText(store, 0, 0, "a");
		const b = addText(store, 0, 100, "b");
		expect(transactions).toHaveBeenCalledTimes(2);
		store.undoManager.stopCapturing();
		store.setGeometry([
			{ id: a, x: 50, y: 60 },
			{ id: b, x: 70, y: 80 },
		]);
		expect(transactions).toHaveBeenCalledTimes(3);
		store.undoManager.undo();
		expect(store.get(a)).toMatchObject({ x: 0, y: 0 });
		expect(store.get(b)).toMatchObject({ x: 0, y: 100 });
	});

	it("keeps quick successive actions as separate undo steps", () => {
		const { store } = setup();
		const id = store.add({
			type: "link",
			x: 0,
			y: 0,
			url: "https://example.com",
			title: "example.com",
		});
		store.update(id, { title: "Reference house" });
		const [copy] = store.duplicate([id]);
		store.undoManager.undo();
		expect(copy && store.get(copy)).toBeUndefined();
		expect(store.get(id)).toMatchObject({ title: "Reference house" });
	});

	it("moves and resizes items", () => {
		const { store } = setup();
		const id = addText(store, 0, 0);
		store.setGeometry([{ id, x: 120, y: -40 }]);
		expect(store.get(id)).toMatchObject({ x: 120, y: -40 });
		store.setGeometry([{ id, x: 100, y: -50, w: 400, h: 90 }]);
		expect(store.get(id)).toMatchObject({ x: 100, y: -50, w: 400, h: 90 });
	});

	it("ignores geometry for items that no longer exist", () => {
		const { store } = setup();
		store.setGeometry([{ id: "gone", x: 1, y: 1 }]);
		expect(store.getItems()).toEqual([]);
	});

	it("duplicates items with an offset, a separate Y.Text, and the next order", () => {
		const { store } = setup();
		const first = addText(store, 0, 0, "Arjun at the window");
		const second = addText(store, 0, 400, "later");
		const [copy] = store.duplicate([first]);
		if (!copy) throw new Error("no copy");
		const original = store.get(first);
		const duplicate = store.get(copy);
		expect(duplicate).toMatchObject({ type: "text", x: 24, y: 24 });
		expect(textOf(duplicate)).toBe("Arjun at the window");
		if (duplicate?.type !== "text" || original?.type !== "text")
			throw new Error("text expected");
		expect(duplicate.text).not.toBe(original.text);
		store.setText(copy, "changed");
		expect(textOf(store.get(first))).toBe("Arjun at the window");
		expect(documentOrder(store)).toEqual([first, copy, second]);
	});

	it("deletes several items at once", () => {
		const { store } = setup();
		const a = addText(store, 0, 0);
		const b = addText(store, 0, 100);
		const c = addText(store, 0, 200);
		store.remove([a, c]);
		expect(documentOrder(store)).toEqual([b]);
	});

	it("gives new items a reading-order position: top to bottom, then left to right", () => {
		const { store } = setup();
		const bottom = addText(store, 0, 300);
		const topRight = addText(store, 400, 0);
		const topLeft = addText(store, 0, 0);
		const middle = addText(store, 200, 150);
		expect(documentOrder(store)).toEqual([topLeft, topRight, middle, bottom]);
	});

	it("sorts plain positions in reading order", () => {
		const sorted = readingOrder([
			{ id: "c", x: 0, y: 50 },
			{ id: "b", x: 30, y: 0 },
			{ id: "a", x: 0, y: 0 },
		]);
		expect(sorted.map((p) => p.id)).toEqual(["a", "b", "c"]);
	});

	it("moves an item up and down in document order by rewriting order", () => {
		const { store } = setup();
		const a = addText(store, 0, 0);
		const b = addText(store, 0, 100);
		const c = addText(store, 0, 200);
		expect(store.moveInDocument(c, "up")).toBe(true);
		expect(documentOrder(store)).toEqual([a, c, b]);
		expect(store.moveInDocument(c, "up")).toBe(true);
		expect(documentOrder(store)).toEqual([c, a, b]);
		expect(store.moveInDocument(c, "up")).toBe(false);
		expect(store.moveInDocument(a, "down")).toBe(true);
		expect(documentOrder(store)).toEqual([c, b, a]);
		expect(store.moveInDocument(a, "down")).toBe(false);
		// Board positions are untouched by reordering.
		expect(store.get(a)).toMatchObject({ x: 0, y: 0 });
	});

	it("updates plain fields such as a link title", () => {
		const { store } = setup();
		const id = store.add({
			type: "link",
			x: 0,
			y: 0,
			url: "https://example.com",
			title: "example.com",
		});
		store.update(id, { title: "Reference house" });
		expect(store.get(id)).toMatchObject({ title: "Reference house" });
	});

	it("stores a note's tag colour as a revision colour name, and none until one is chosen", () => {
		const { doc, store } = setup();
		const id = addText(store, 0, 0, "Wants");
		expect(store.get(id)).not.toHaveProperty("tag");
		store.update(id, { tag: "Pink" });
		expect(doc.getMap<Y.Map<unknown>>("items").get(id)?.get("tag")).toBe(
			"Pink",
		);
		expect(store.get(id)).toMatchObject({ tag: "Pink" });
		store.undoManager.undo();
		expect(store.get(id)).not.toHaveProperty("tag");
	});

	it("keeps both people's typing when two edit one note at once", () => {
		const docA = new Y.Doc();
		const docB = new Y.Doc();
		connect(docA, docB);
		const storeA = createBoardStore(docA);
		const storeB = createBoardStore(docB);
		const id = addText(storeA, 0, 0, "hello world");
		expect(textOf(storeB.get(id))).toBe("hello world");

		// Apply concurrent edits without syncing in between.
		const offline = new Y.Doc();
		Y.applyUpdate(offline, Y.encodeStateAsUpdate(docB));
		const storeOffline = createBoardStore(offline);
		storeA.setText(id, "hello big world");
		storeOffline.setText(id, "hello world!");
		Y.applyUpdate(docA, Y.encodeStateAsUpdate(offline), "offline");
		expect(textOf(storeA.get(id))).toBe("hello big world!");
		expect(textOf(storeB.get(id))).toBe("hello big world!");
	});

	it("notifies subscribers and keeps unchanged item snapshots stable", () => {
		const { store } = setup();
		const a = addText(store, 0, 0);
		const b = addText(store, 0, 100);
		const before = store.getItems();
		expect(store.getItems()).toBe(before);
		const listener = vi.fn();
		const unsubscribe = store.subscribe(listener);
		store.setGeometry([{ id: b, x: 5, y: 105 }]);
		expect(listener).toHaveBeenCalled();
		const after = store.getItems();
		expect(after).not.toBe(before);
		expect(after.find((i) => i.id === a)).toBe(before.find((i) => i.id === a));
		expect(after.find((i) => i.id === b)).not.toBe(
			before.find((i) => i.id === b),
		);
		unsubscribe();
		store.setGeometry([{ id: b, x: 6, y: 106 }]);
		expect(listener).toHaveBeenCalledTimes(1);
	});

	it("keeps the snapshot array when only text inside a note changes", () => {
		const { store } = setup();
		const a = addText(store, 0, 0);
		const before = store.getItems();
		store.setText(a, "typed");
		expect(store.getItems()).toBe(before);
	});

	it("shows other people's changes", () => {
		const docA = new Y.Doc();
		const docB = new Y.Doc();
		connect(docA, docB);
		const storeA = createBoardStore(docA);
		const storeB = createBoardStore(docB);
		const listener = vi.fn();
		storeB.subscribe(listener);
		const id = addText(storeA, 10, 10, "from A");
		expect(listener).toHaveBeenCalled();
		expect(textOf(storeB.get(id))).toBe("from A");
		// Remote changes are not on the local undo stack.
		expect(storeB.undoManager.canUndo()).toBe(false);
	});

	it("skips malformed items instead of failing", () => {
		const { doc, store } = setup();
		const bad = new Y.Map<unknown>();
		doc.transact(() => {
			doc.getMap<Y.Map<unknown>>("items").set("bad", bad);
			bad.set("type", "text");
		});
		addText(store, 0, 0, "fine");
		expect(store.getItems()).toHaveLength(1);
	});
});
