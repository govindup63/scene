import type { ArrowEnd, BoardItemType, DrawingPoint } from "@scene/shared";
import { useSyncExternalStore } from "react";
import * as Y from "yjs";
import { ownerOf, planLayout } from "../characters/assign";
import {
	arrowBounds,
	type Rect,
	type RectLookup,
	resolveArrow,
} from "./arrows";
import { isPeaks } from "./audio";

interface ItemBase {
	id: string;
	x: number;
	y: number;
	w: number;
	h: number;
	order: number;
}

interface OwnedBase extends ItemBase {
	characterId: string | null;
}

export type FileItemType = "image" | "audio" | "attachment";

export type TextSource = "transcript" | "interview" | "coverage";
export type DescribedBy = "reader" | "writer";

// `tag` is a revision colour name; a note without one is tagged Ink. `source` marks a note the
// Reader made.
export type TextDeskItem = OwnedBase & {
	type: "text";
	text: Y.Text;
	tag?: string;
	source?: TextSource;
};
// Audio items get `peaks` and `duration` once someone who can edit has decoded the sound.
// Images get a `description` from the Reader or the writer, and `describedBy` says which.
export type FileDeskItem = OwnedBase & {
	type: FileItemType;
	fileId: string;
	fileName: string;
	mime: string;
	peaks?: number[];
	duration?: number;
	description?: string;
	describedBy?: DescribedBy;
};
export type LinkDeskItem = OwnedBase & {
	type: "link";
	url: string;
	title: string;
};
export type DrawingDeskItem = OwnedBase & {
	type: "drawing";
	points: DrawingPoint[];
	color: string;
};
export type CharacterFrameDeskItem = ItemBase & {
	type: "character";
	characterRef: string;
};
// Arrows never belong to a character: `characterId` stays null.
export type ArrowDeskItem = OwnedBase & {
	type: "arrow";
	from: ArrowEnd;
	to: ArrowEnd;
	color: string;
};

// A read-only snapshot of one item in the board document. Text stays a live Y.Text.
export type DeskItem =
	| TextDeskItem
	| FileDeskItem
	| LinkDeskItem
	| DrawingDeskItem
	| CharacterFrameDeskItem
	| ArrowDeskItem;

type Placement = { x: number; y: number; w?: number; h?: number };

type NewPlacedItem = Placement &
	(
		| { type: "text"; text?: string; source?: TextSource }
		| { type: FileItemType; fileId: string; fileName: string; mime: string }
		| { type: "link"; url: string; title: string }
		| { type: "drawing"; points: DrawingPoint[]; color: string }
		| { type: "character"; characterRef: string }
	);

// An arrow's box is worked out from its ends.
export type NewDeskItem =
	| NewPlacedItem
	| { type: "arrow"; from: ArrowEnd; to: ArrowEnd; color: string };

export type ItemPatch = Partial<{
	title: string;
	url: string;
	color: string;
	tag: string;
	characterId: string | null;
}>;

export interface Geometry {
	id: string;
	x?: number;
	y?: number;
	w?: number;
	h?: number;
}

export const DEFAULT_SIZE: Record<
	NewPlacedItem["type"],
	{ w: number; h: number }
> = {
	text: { w: 240, h: 40 },
	image: { w: 320, h: 240 },
	audio: { w: 240, h: 264 },
	attachment: { w: 260, h: 72 },
	link: { w: 280, h: 84 },
	drawing: { w: 100, h: 100 },
	character: { w: 480, h: 360 },
};

const DUPLICATE_OFFSET = 24;

export interface BoardStore {
	doc: Y.Doc;
	undoManager: Y.UndoManager;
	getItems: () => DeskItem[];
	get: (id: string) => DeskItem | undefined;
	subscribe: (listener: () => void) => () => void;
	add: (input: NewDeskItem) => string;
	update: (id: string, patch: ItemPatch) => void;
	setGeometry: (changes: Geometry[]) => void;
	setArrowEnd: (id: string, end: "from" | "to", value: ArrowEnd) => void;
	setAudioPeaks: (id: string, peaks: number[], duration: number) => void;
	// A description typed by the writer, which makes it theirs.
	setDescription: (id: string, value: string) => void;
	duplicate: (ids: string[]) => string[];
	// `rectOf` gives items' rectangles as shown, so arrow ends freed by the removal stay where
	// they were drawn. Without it the stored rectangles are used.
	remove: (ids: string[], rectOf?: RectLookup) => void;
	moveInDocument: (id: string, direction: "up" | "down") => boolean;
	setText: (id: string, value: string) => void;
}

type Point = { x: number; y: number };

export function compareReading(a: Point, b: Point): number {
	return a.y - b.y || a.x - b.x;
}

export function readingOrder<T extends Point>(items: T[]): T[] {
	return [...items].sort(compareReading);
}

function byOrder(a: DeskItem, b: DeskItem): number {
	return a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function between(before: number | undefined, after: number | undefined) {
	if (before === undefined && after === undefined) return 0;
	if (before === undefined) return (after as number) - 1;
	if (after === undefined) return before + 1;
	return (before + after) / 2;
}

function isNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

function isPoints(value: unknown): value is DrawingPoint[] {
	return (
		Array.isArray(value) &&
		value.every(
			(p) => Array.isArray(p) && p.length === 3 && p.every((n) => isNumber(n)),
		)
	);
}

function isEnd(value: unknown): value is ArrowEnd {
	if (typeof value !== "object" || value === null) return false;
	const end = value as Record<string, unknown>;
	return (
		(typeof end.itemId === "string" || end.itemId === null) &&
		isNumber(end.x) &&
		isNumber(end.y)
	);
}

function isSource(value: unknown): value is TextSource {
	return (
		value === "transcript" || value === "interview" || value === "coverage"
	);
}

function sameEnd(a: ArrowEnd, b: ArrowEnd): boolean {
	return a.itemId === b.itemId && a.x === b.x && a.y === b.y;
}

// An end attached to an item that is not on the board (someone removed it while the arrow was
// being drawn) reads as free at its last known position.
function readEnd(value: ArrowEnd, exists: (id: string) => boolean): ArrowEnd {
	if (value.itemId === null || exists(value.itemId)) return value;
	return { itemId: null, x: value.x, y: value.y };
}

function readItem(
	id: string,
	map: Y.Map<unknown>,
	exists: (id: string) => boolean,
): DeskItem | null {
	const type = map.get("type") as BoardItemType | undefined;
	const x = map.get("x");
	const y = map.get("y");
	const w = map.get("w");
	const h = map.get("h");
	const order = map.get("order");
	if (!isNumber(x) || !isNumber(y) || !isNumber(w) || !isNumber(h)) return null;
	if (!isNumber(order)) return null;
	const base = { id, x, y, w, h, order };
	if (type === "character") {
		const characterRef = map.get("characterRef");
		if (typeof characterRef !== "string") return null;
		return { ...base, type, characterRef };
	}
	const rawCharacter = map.get("characterId");
	const owned = {
		...base,
		characterId: typeof rawCharacter === "string" ? rawCharacter : null,
	};
	switch (type) {
		case "text": {
			const text = map.get("text");
			if (!(text instanceof Y.Text)) return null;
			const tag = map.get("tag");
			const source = map.get("source");
			const note: TextDeskItem = { ...owned, type, text };
			if (typeof tag === "string") note.tag = tag;
			if (isSource(source)) note.source = source;
			return note;
		}
		case "image":
		case "audio":
		case "attachment": {
			const fileId = map.get("fileId");
			const fileName = map.get("fileName");
			const mime = map.get("mime");
			if (typeof fileId !== "string" || typeof fileName !== "string")
				return null;
			const file: FileDeskItem = {
				...owned,
				type,
				fileId,
				fileName,
				mime: typeof mime === "string" ? mime : "",
			};
			const peaks = map.get("peaks");
			const duration = map.get("duration");
			if (type === "audio" && isPeaks(peaks)) file.peaks = peaks;
			if (type === "audio" && isNumber(duration) && duration > 0)
				file.duration = duration;
			const description = map.get("description");
			const describedBy = map.get("describedBy");
			if (type === "image" && typeof description === "string") {
				file.description = description;
				if (describedBy === "reader" || describedBy === "writer")
					file.describedBy = describedBy;
			}
			return file;
		}
		case "link": {
			const url = map.get("url");
			const title = map.get("title");
			if (typeof url !== "string") return null;
			return {
				...owned,
				type,
				url,
				title: typeof title === "string" ? title : "",
			};
		}
		case "drawing": {
			const points = map.get("points");
			const color = map.get("color");
			if (!isPoints(points)) return null;
			return {
				...owned,
				type,
				points,
				color: typeof color === "string" ? color : "currentColor",
			};
		}
		case "arrow": {
			const from = map.get("from");
			const to = map.get("to");
			const color = map.get("color");
			if (!isEnd(from) || !isEnd(to)) return null;
			return {
				...owned,
				type,
				from: readEnd(from, exists),
				to: readEnd(to, exists),
				color: typeof color === "string" ? color : "currentColor",
			};
		}
		default:
			return null;
	}
}

function shallowEqual(a: DeskItem, b: DeskItem): boolean {
	const keysA = Object.keys(a) as (keyof DeskItem)[];
	if (keysA.length !== Object.keys(b).length) return false;
	return keysA.every((key) => {
		const left: unknown = a[key];
		const right: unknown = b[key];
		if (left === right) return true;
		return isEnd(left) && isEnd(right) && sameEnd(left, right);
	});
}

export function newItemId(): string {
	return crypto.randomUUID();
}

// Rewrites `ytext` to `next` by replacing only the span that changed, so concurrent edits elsewhere
// in the same text survive.
export function applyTextDiff(ytext: Y.Text, next: string) {
	const current = ytext.toString();
	if (current === next) return;
	let start = 0;
	const max = Math.min(current.length, next.length);
	while (start < max && current[start] === next[start]) start++;
	let endCurrent = current.length;
	let endNext = next.length;
	while (
		endCurrent > start &&
		endNext > start &&
		current[endCurrent - 1] === next[endNext - 1]
	) {
		endCurrent--;
		endNext--;
	}
	if (endCurrent > start) ytext.delete(start, endCurrent - start);
	if (endNext > start) ytext.insert(start, next.slice(start, endNext));
}

export function createBoardStore(doc: Y.Doc): BoardStore {
	const items = doc.getMap<Y.Map<unknown>>("items");
	const origin = Symbol("desk");
	const undoManager = new Y.UndoManager(items, {
		trackedOrigins: new Set([origin]),
	});
	let cache: DeskItem[] = [];
	let byId = new Map<string, DeskItem>();
	let dirty = true;

	function rebuild() {
		const next: DeskItem[] = [];
		const nextById = new Map<string, DeskItem>();
		let changed = false;
		const exists = (id: string) => items.has(id);
		for (const [id, map] of items) {
			const fresh = readItem(id, map, exists);
			if (!fresh) continue;
			const previous = byId.get(id);
			const item = previous && shallowEqual(previous, fresh) ? previous : fresh;
			if (item !== previous) changed = true;
			next.push(item);
			nextById.set(id, item);
		}
		if (nextById.size !== byId.size) changed = true;
		next.sort(byOrder);
		if (!changed && next.every((item, index) => cache[index] === item)) {
			dirty = false;
			return;
		}
		cache = next;
		byId = nextById;
		dirty = false;
	}

	function getItems() {
		if (dirty) rebuild();
		return cache;
	}

	function get(id: string) {
		if (dirty) rebuild();
		return byId.get(id);
	}

	const listeners = new Set<() => void>();
	items.observeDeep(() => {
		dirty = true;
		for (const listener of listeners) listener();
	});

	function subscribe(listener: () => void) {
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	}

	// Each board action is its own undo step. Typing is the exception: keystrokes close together
	// merge, as they do in any text field.
	function transact(fn: () => void, merge = false) {
		if (!merge) undoManager.stopCapturing();
		doc.transact(fn, origin);
		if (!merge) undoManager.stopCapturing();
	}

	function orderFor(position: Point): number {
		const sorted = getItems();
		const nextIndex = sorted.findIndex(
			(item) => compareReading(position, item) < 0,
		);
		if (nextIndex === -1) return between(sorted.at(-1)?.order, undefined);
		return between(sorted[nextIndex - 1]?.order, sorted[nextIndex]?.order);
	}

	function orderAfter(id: string): number {
		const sorted = getItems();
		const index = sorted.findIndex((item) => item.id === id);
		return between(sorted[index]?.order, sorted[index + 1]?.order);
	}

	function insert(fields: Record<string, unknown>): string {
		const id = newItemId();
		const map = new Y.Map<unknown>();
		for (const [key, value] of Object.entries(fields)) map.set(key, value);
		map.set("id", id);
		items.set(id, map);
		return id;
	}

	function storedRect(id: string): Rect | undefined {
		const item = get(id);
		return item && item.type !== "arrow" ? item : undefined;
	}

	function writeArrow(map: Y.Map<unknown>, from: ArrowEnd, to: ArrowEnd) {
		map.set("from", from);
		map.set("to", to);
		for (const [key, value] of Object.entries(arrowBounds(from, to))) {
			if (map.get(key) !== value) map.set(key, value);
		}
	}

	// Ends attached to items in `gone` become free where they are drawn now.
	function freeEnds(gone: Set<string>, rectOf: RectLookup) {
		for (const item of getItems()) {
			if (item.type !== "arrow" || gone.has(item.id)) continue;
			const fromGone = item.from.itemId !== null && gone.has(item.from.itemId);
			const toGone = item.to.itemId !== null && gone.has(item.to.itemId);
			const map = items.get(item.id);
			if ((!fromGone && !toGone) || !map) continue;
			const points = resolveArrow(item.from, item.to, rectOf);
			writeArrow(
				map,
				fromGone ? { itemId: null, ...points.from } : item.from,
				toGone ? { itemId: null, ...points.to } : item.to,
			);
		}
	}

	function add(input: NewDeskItem): string {
		if (input.type === "arrow") {
			const bounds = arrowBounds(input.from, input.to);
			let arrowId = "";
			transact(() => {
				arrowId = insert({
					type: "arrow",
					...bounds,
					order: orderFor(bounds),
					characterId: null,
					from: input.from,
					to: input.to,
					color: input.color,
				});
			});
			return arrowId;
		}
		const size = DEFAULT_SIZE[input.type];
		const rect = {
			x: input.x,
			y: input.y,
			w: input.w ?? size.w,
			h: input.h ?? size.h,
		};
		const fields: Record<string, unknown> = {
			type: input.type,
			...rect,
			order: orderFor(input),
		};
		if (input.type !== "character")
			fields.characterId = ownerOf(getItems(), rect);
		switch (input.type) {
			case "text":
				fields.text = new Y.Text(input.text ?? "");
				if (input.source) fields.source = input.source;
				break;
			case "image":
			case "audio":
			case "attachment":
				fields.fileId = input.fileId;
				fields.fileName = input.fileName;
				fields.mime = input.mime;
				break;
			case "link":
				fields.url = input.url;
				fields.title = input.title;
				break;
			case "drawing":
				fields.points = input.points;
				fields.color = input.color;
				break;
			case "character":
				fields.characterRef = input.characterRef;
				break;
		}
		let id = "";
		transact(() => {
			id = insert(fields);
		});
		return id;
	}

	function update(id: string, patch: ItemPatch) {
		const map = items.get(id);
		if (!map) return;
		transact(() => {
			for (const [key, value] of Object.entries(patch)) {
				if (value !== undefined) map.set(key, value);
			}
		});
	}

	// Moving a character frame carries its items along, and an item whose centre lands in a
	// frame now belongs to that character. A moved arrow takes both its ends along; arrows
	// attached to moved items get their ends' last known positions updated.
	function setGeometry(changes: Geometry[]) {
		const present = changes.filter((change) => items.has(change.id));
		if (present.length === 0) return;
		const current = getItems();
		const plan = planLayout(current, present);
		const placed = new Map<string, Rect>();
		for (const item of current) placed.set(item.id, { ...item });
		for (const change of plan) {
			const rect = placed.get(change.id);
			if (!rect) continue;
			for (const key of ["x", "y", "w", "h"] as const) {
				const value = change[key];
				if (isNumber(value)) rect[key] = value;
			}
		}
		const moved = new Set(plan.map((change) => change.id));
		const arrows: [string, ArrowEnd, ArrowEnd][] = [];
		for (const item of current) {
			if (item.type !== "arrow") continue;
			if (moved.has(item.id)) {
				const rect = placed.get(item.id) as Rect;
				const dx = rect.x - item.x;
				const dy = rect.y - item.y;
				const shift = (end: ArrowEnd) => ({
					...end,
					x: end.x + dx,
					y: end.y + dy,
				});
				arrows.push([item.id, shift(item.from), shift(item.to)]);
				continue;
			}
			const follows = [item.from.itemId, item.to.itemId].some(
				(id) => id !== null && moved.has(id),
			);
			if (!follows) continue;
			const points = resolveArrow(item.from, item.to, (id) =>
				get(id)?.type === "arrow" ? undefined : placed.get(id),
			);
			arrows.push([
				item.id,
				{ ...item.from, ...points.from },
				{ ...item.to, ...points.to },
			]);
		}
		transact(() => {
			for (const { id, characterId, ...rect } of plan) {
				const map = items.get(id);
				if (!map) continue;
				for (const [key, value] of Object.entries(rect)) {
					if (isNumber(value) && map.get(key) !== value) map.set(key, value);
				}
				if (characterId !== undefined) map.set("characterId", characterId);
			}
			for (const [id, from, to] of arrows) {
				const map = items.get(id);
				if (map) writeArrow(map, from, to);
			}
		});
	}

	function setArrowEnd(id: string, end: "from" | "to", value: ArrowEnd) {
		const item = get(id);
		const map = items.get(id);
		if (item?.type !== "arrow" || !map) return;
		const ends = { from: item.from, to: item.to, [end]: value };
		transact(() => writeArrow(map, ends.from, ends.to));
	}

	// The waveform is not something a person did, so it stays off the undo stack.
	function setAudioPeaks(id: string, peaks: number[], duration: number) {
		const map = items.get(id);
		if (map?.get("type") !== "audio") return;
		doc.transact(() => {
			map.set("peaks", peaks);
			map.set("duration", duration);
		});
	}

	function setDescription(id: string, value: string) {
		const map = items.get(id);
		if (map?.get("type") !== "image") return;
		transact(() => {
			map.set("description", value);
			map.set("describedBy", "writer");
		}, true);
	}

	function duplicate(ids: string[]): string[] {
		const created: string[] = [];
		transact(() => {
			for (const id of ids) {
				const source = items.get(id);
				if (!source || source.get("type") === "character") continue;
				const fields: Record<string, unknown> = {};
				for (const [key, value] of source) {
					fields[key] =
						value instanceof Y.Text ? new Y.Text(value.toString()) : value;
				}
				fields.x = Number(fields.x) + DUPLICATE_OFFSET;
				fields.y = Number(fields.y) + DUPLICATE_OFFSET;
				const item = get(id);
				// A copy of an arrow sits beside the original, so neither of its ends is attached.
				if (item?.type === "arrow") {
					const shift = (end: ArrowEnd) => ({
						itemId: null,
						x: end.x + DUPLICATE_OFFSET,
						y: end.y + DUPLICATE_OFFSET,
					});
					const from = shift(item.from);
					const to = shift(item.to);
					Object.assign(fields, { from, to, ...arrowBounds(from, to) });
				}
				fields.order = orderAfter(id);
				created.push(insert(fields));
			}
		});
		return created;
	}

	// Items in a removed character frame stay on the board and no longer belong to anyone.
	// A frame is removed together with its character, so removing it is kept off the undo stack:
	// undo would bring back a frame for a character that no longer exists.
	function remove(ids: string[], rectOf: RectLookup = storedRect) {
		const frames = new Set<string>();
		const freed = new Set<string>();
		for (const id of ids) {
			const item = get(id);
			if (item?.type !== "character") continue;
			frames.add(id);
			freed.add(item.characterRef);
		}
		if (frames.size > 0) {
			doc.transact(() => {
				freeEnds(frames, rectOf);
				for (const id of frames) items.delete(id);
				for (const item of getItems()) {
					if (item.type === "character") continue;
					if (item.characterId !== null && freed.has(item.characterId))
						items.get(item.id)?.set("characterId", null);
				}
			});
		}
		const rest = ids.filter((id) => !frames.has(id));
		if (rest.length === 0) return;
		transact(() => {
			freeEnds(new Set(rest), rectOf);
			for (const id of rest) items.delete(id);
		});
	}

	// Arrows are not in the document, so moving steps over them.
	function moveInDocument(id: string, direction: "up" | "down"): boolean {
		const sorted = getItems().filter((item) => item.type !== "arrow");
		const index = sorted.findIndex((item) => item.id === id);
		if (index === -1) return false;
		let order: number;
		if (direction === "up") {
			if (index === 0) return false;
			order = between(sorted[index - 2]?.order, sorted[index - 1]?.order);
		} else {
			if (index === sorted.length - 1) return false;
			order = between(sorted[index + 1]?.order, sorted[index + 2]?.order);
		}
		transact(() => {
			items.get(id)?.set("order", order);
		});
		return true;
	}

	function setText(id: string, value: string) {
		const text = items.get(id)?.get("text");
		if (!(text instanceof Y.Text)) return;
		transact(() => applyTextDiff(text, value), true);
	}

	return {
		doc,
		undoManager,
		getItems,
		get,
		subscribe,
		add,
		update,
		setGeometry,
		setArrowEnd,
		setAudioPeaks,
		setDescription,
		duplicate,
		remove,
		moveInDocument,
		setText,
	};
}

export function useBoardItems(store: BoardStore): DeskItem[] {
	return useSyncExternalStore(store.subscribe, store.getItems);
}

export function useYText(text: Y.Text): string {
	return useSyncExternalStore(
		(listener) => {
			text.observe(listener);
			return () => text.unobserve(listener);
		},
		() => text.toString(),
	);
}
