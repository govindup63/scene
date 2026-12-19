import type { CharacterFrameDeskItem, DeskItem, Geometry } from "../desk/store";

type Point = { x: number; y: number };
type Rect = Point & { w: number; h: number };

// A geometry change as written to the board, with the owner it implies.
export type Placement = Geometry & { characterId?: string | null };

const GAP = 80;

function centre(rect: Rect): Point {
	return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
}

function contains(rect: Rect, point: Point): boolean {
	return (
		point.x >= rect.x &&
		point.x <= rect.x + rect.w &&
		point.y >= rect.y &&
		point.y <= rect.y + rect.h
	);
}

function isFrame(item: DeskItem): item is CharacterFrameDeskItem {
	return item.type === "character";
}

// The character whose frame holds `point`. Where frames overlap, the smallest one wins, so a
// frame drawn inside another still collects its own items.
export function ownerAt(items: DeskItem[], point: Point): string | null {
	let best: CharacterFrameDeskItem | null = null;
	for (const item of items) {
		if (!isFrame(item) || !contains(item, point)) continue;
		if (!best || item.w * item.h < best.w * best.h) best = item;
	}
	return best?.characterRef ?? null;
}

export function ownerOf(items: DeskItem[], rect: Rect): string | null {
	return ownerAt(items, centre(rect));
}

// Turns the moves and resizes the writer made into what the board must store: items carried by
// a moved frame, and new owners for items whose centre changed frame.
export function planLayout(
	items: DeskItem[],
	changes: Geometry[],
): Placement[] {
	const byId = new Map(items.map((item) => [item.id, item]));
	const explicit = new Map(changes.map((change) => [change.id, change]));
	const placed = new Map<string, Rect>();
	for (const item of items) {
		const change = explicit.get(item.id);
		placed.set(item.id, change ? { ...item, ...definedRect(change) } : item);
	}

	const plan = new Map<string, Placement>();
	for (const change of changes) plan.set(change.id, { ...change });

	let resizedFrame = false;
	for (const change of changes) {
		const item = byId.get(change.id);
		if (!item || !isFrame(item)) continue;
		const next = placed.get(item.id) as Rect;
		if (next.w !== item.w || next.h !== item.h) resizedFrame = true;
		const dx = next.x - item.x;
		const dy = next.y - item.y;
		if (dx === 0 && dy === 0) continue;
		for (const member of items) {
			if (isFrame(member) || member.characterId !== item.characterRef) continue;
			if (explicit.has(member.id)) continue;
			const moved = { ...member, x: member.x + dx, y: member.y + dy };
			placed.set(member.id, moved);
			plan.set(member.id, { id: member.id, x: moved.x, y: moved.y });
		}
	}

	const frames = items
		.filter(isFrame)
		.map((frame) => ({ ...frame, ...(placed.get(frame.id) as Rect) }));
	for (const item of items) {
		if (isFrame(item) || item.type === "arrow") continue;
		// Items carried with their frame keep their owner; other items are judged again when
		// they moved themselves, or when a frame changed size around them.
		const carried = plan.has(item.id) && !explicit.has(item.id);
		if (carried || (!explicit.has(item.id) && !resizedFrame)) continue;
		const owner = ownerOf(frames, placed.get(item.id) as Rect);
		if (owner === item.characterId) continue;
		plan.set(item.id, {
			...plan.get(item.id),
			id: item.id,
			characterId: owner,
		});
	}
	return [...plan.values()];
}

function definedRect(change: Geometry): Partial<Rect> {
	const rect: Partial<Rect> = {};
	if (change.x !== undefined) rect.x = change.x;
	if (change.y !== undefined) rect.y = change.y;
	if (change.w !== undefined) rect.w = change.w;
	if (change.h !== undefined) rect.h = change.h;
	return rect;
}

function overlaps(a: Rect, b: Rect): boolean {
	return (
		a.x < b.x + b.w + GAP / 2 &&
		b.x < a.x + a.w + GAP / 2 &&
		a.y < b.y + b.h + GAP / 2 &&
		b.y < a.y + a.h + GAP / 2
	);
}

// Somewhere a new frame of `size` covers nothing: `wanted` if it is clear, otherwise just to the
// right of everything on the board.
export function freeSpot(
	items: DeskItem[],
	size: { w: number; h: number },
	wanted?: Point,
): Point {
	if (items.length === 0) return wanted ?? { x: 0, y: 0 };
	if (wanted && !items.some((item) => overlaps(item, { ...wanted, ...size })))
		return wanted;
	const right = Math.max(...items.map((item) => item.x + item.w));
	const top = Math.min(...items.map((item) => item.y));
	return { x: right + GAP, y: wanted?.y ?? top };
}
