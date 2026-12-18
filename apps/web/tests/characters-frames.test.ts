import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { freeSpot, ownerAt } from "../src/features/characters/assign";
import {
	type BoardStore,
	createBoardStore,
	type DeskItem,
} from "../src/features/desk/store";

function setup() {
	const doc = new Y.Doc();
	const store = createBoardStore(doc);
	return { doc, store };
}

function frame(store: BoardStore, characterRef: string, x = 0, y = 0) {
	return store.add({ type: "character", characterRef, x, y, w: 400, h: 300 });
}

function owner(store: BoardStore, id: string): string | null | undefined {
	const item = store.get(id);
	if (!item || item.type === "character") return undefined;
	return item.characterId;
}

function at(store: BoardStore, id: string) {
	const item = store.get(id) as DeskItem;
	return { x: item.x, y: item.y };
}

describe("character frames on the board", () => {
	it("stores a frame with its characterRef and no characterId", () => {
		const { doc, store } = setup();
		const id = frame(store, "c-arjun", 10, 20);
		const raw = doc.getMap<Y.Map<unknown>>("items").get(id);
		expect(raw?.get("type")).toBe("character");
		expect(raw?.get("characterRef")).toBe("c-arjun");
		expect(raw?.has("characterId")).toBe(false);
		expect(store.get(id)).toMatchObject({
			type: "character",
			characterRef: "c-arjun",
			x: 10,
			y: 20,
			w: 400,
			h: 300,
		});
	});

	it("gives an item dropped with its centre inside a frame to that character", () => {
		const { store } = setup();
		frame(store, "c-arjun");
		const inside = store.add({ type: "text", x: 100, y: 100, text: "Wants" });
		// Its top-left corner is inside, but its centre is not.
		const straddling = store.add({
			type: "image",
			x: 300,
			y: 250,
			w: 300,
			h: 200,
			fileId: "f1",
			fileName: "a.png",
			mime: "image/png",
		});
		const outside = store.add({ type: "text", x: 900, y: 100, text: "Far" });
		expect(owner(store, inside)).toBe("c-arjun");
		expect(owner(store, straddling)).toBeNull();
		expect(owner(store, outside)).toBeNull();
	});

	it("sets characterId when an item is moved into a frame and clears it when moved out", () => {
		const { store } = setup();
		frame(store, "c-arjun");
		const note = store.add({ type: "text", x: 900, y: 100, text: "Note" });
		expect(owner(store, note)).toBeNull();

		store.setGeometry([{ id: note, x: 50, y: 50 }]);
		expect(owner(store, note)).toBe("c-arjun");

		store.setGeometry([{ id: note, x: 1200, y: 50 }]);
		expect(owner(store, note)).toBeNull();
	});

	it("picks the smallest frame when frames overlap", () => {
		const { store } = setup();
		frame(store, "c-big");
		store.add({
			type: "character",
			characterRef: "c-small",
			x: 50,
			y: 50,
			w: 150,
			h: 150,
		});
		const note = store.add({ type: "text", x: 60, y: 80, w: 100, h: 40 });
		expect(owner(store, note)).toBe("c-small");
		expect(ownerAt(store.getItems(), { x: 350, y: 250 })).toBe("c-big");
		expect(ownerAt(store.getItems(), { x: 2000, y: 0 })).toBeNull();
	});

	it("moving a frame carries the items that belong to it, in one undo step", () => {
		const { store } = setup();
		const arjun = frame(store, "c-arjun");
		const member = store.add({ type: "text", x: 40, y: 40, text: "Wants" });
		const stranger = store.add({ type: "text", x: 900, y: 40, text: "Rain" });

		store.setGeometry([{ id: arjun, x: 1000, y: 500 }]);

		expect(at(store, arjun)).toEqual({ x: 1000, y: 500 });
		expect(at(store, member)).toEqual({ x: 1040, y: 540 });
		expect(owner(store, member)).toBe("c-arjun");
		// The frame now covers the stranger's old spot but did not take it.
		expect(at(store, stranger)).toEqual({ x: 900, y: 40 });
		expect(owner(store, stranger)).toBeNull();

		store.undoManager.undo();
		expect(at(store, arjun)).toEqual({ x: 0, y: 0 });
		expect(at(store, member)).toEqual({ x: 40, y: 40 });
	});

	it("does not move a member twice when it is dragged along with its frame", () => {
		const { store } = setup();
		const arjun = frame(store, "c-arjun");
		const member = store.add({ type: "text", x: 40, y: 40, text: "Wants" });
		store.setGeometry([
			{ id: arjun, x: 100, y: 0 },
			{ id: member, x: 140, y: 40 },
		]);
		expect(at(store, member)).toEqual({ x: 140, y: 40 });
		expect(owner(store, member)).toBe("c-arjun");
	});

	it("resizing a frame takes in items now inside it and lets go of those left outside", () => {
		const { store } = setup();
		const arjun = frame(store, "c-arjun");
		const member = store.add({ type: "text", x: 300, y: 200, w: 40, h: 40 });
		const neighbour = store.add({ type: "text", x: 500, y: 40, w: 40, h: 40 });
		expect(owner(store, member)).toBe("c-arjun");
		expect(owner(store, neighbour)).toBeNull();

		store.setGeometry([{ id: arjun, x: 0, y: 0, w: 600, h: 150 }]);
		expect(owner(store, member)).toBeNull();
		expect(owner(store, neighbour)).toBe("c-arjun");
	});

	it("removing a frame frees its items and leaves them on the board", () => {
		const { store } = setup();
		const arjun = frame(store, "c-arjun");
		const member = store.add({ type: "text", x: 40, y: 40, text: "Wants" });
		store.remove([arjun]);
		expect(store.get(arjun)).toBeUndefined();
		expect(owner(store, member)).toBeNull();
	});

	it("is not copied by duplicate", () => {
		const { store } = setup();
		const arjun = frame(store, "c-arjun");
		expect(store.duplicate([arjun])).toEqual([]);
	});
});

describe("freeSpot", () => {
	it("uses the wanted spot when nothing is there", () => {
		expect(freeSpot([], { w: 400, h: 300 }, { x: 10, y: 20 })).toEqual({
			x: 10,
			y: 20,
		});
	});

	it("moves to the right of everything when the spot is taken", () => {
		const { store } = setup();
		store.add({ type: "text", x: 0, y: 0, w: 200, h: 100 });
		store.add({ type: "text", x: 500, y: 300, w: 200, h: 100 });
		const spot = freeSpot(
			store.getItems(),
			{ w: 400, h: 300 },
			{ x: 50, y: 0 },
		);
		expect(spot.x).toBeGreaterThanOrEqual(700);
		expect(spot.y).toBe(0);
	});

	it("starts at the top left of the board when no spot is wanted", () => {
		const { store } = setup();
		store.add({ type: "text", x: 100, y: 60, w: 200, h: 100 });
		const spot = freeSpot(store.getItems(), { w: 400, h: 300 });
		expect(spot.x).toBeGreaterThanOrEqual(300);
		expect(spot.y).toBe(60);
	});
});

describe("deleting a character frame", () => {
	it("does not bring back a deleted frame on undo, since its character is gone", () => {
		const { store } = setup();
		const frameId = frame(store, "c-arjun");
		const note = store.add({ type: "text", x: 20, y: 20, text: "His" });
		const loose = store.add({ type: "text", x: 900, y: 20, text: "Rain" });
		store.undoManager.stopCapturing();
		store.remove([frameId, loose]);
		expect(store.get(frameId)).toBeUndefined();
		expect(owner(store, note)).toBeNull();

		store.undoManager.undo();
		expect(store.get(frameId)).toBeUndefined();
		expect(owner(store, note)).toBeNull();
		// The rest of the same deletion still comes back.
		expect(store.get(loose)).toBeDefined();
	});
});
