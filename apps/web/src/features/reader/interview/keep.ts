import type {
	BoardStore,
	CharacterFrameDeskItem,
	DeskItem,
} from "../../desk/store";

type Point = { x: number; y: number };
type Size = { w: number; h: number };

// Inside the frame: clear of its edges, and below its name tab.
const INSET = 16;
const BELOW_TAB = 48;
const GAP = 12;
const STEP = 8;
const NOTE_WIDTH = 240;

function overlaps(a: Point & Size, b: Point & Size): boolean {
	return (
		a.x < b.x + b.w + GAP &&
		b.x < a.x + a.w + GAP &&
		a.y < b.y + b.h + GAP &&
		b.y < a.y + a.h + GAP
	);
}

// The first free place inside `frame` for a card of `size`, reading from the top left, so it
// lands beside the character's other notes. A full frame puts it at the top left anyway: it
// still belongs to them, and the writer can move it.
export function noteSpot(
	items: DeskItem[],
	frame: CharacterFrameDeskItem,
	size: Size,
): Point {
	// A note grows with its text on the board, past the height it was stored with.
	const others = items
		.filter((item) => item.type !== "character" && item.type !== "arrow")
		.map((item) =>
			item.type === "text"
				? {
						...item,
						h: Math.max(item.h, noteHeight(item.text.toString(), item.w)),
					}
				: item,
		);
	const left = frame.x + INSET;
	const top = frame.y + BELOW_TAB;
	for (let y = top; y + size.h <= frame.y + frame.h - INSET; y += STEP) {
		for (let x = left; x + size.w <= frame.x + frame.w - INSET; x += STEP) {
			const spot = { x, y, ...size };
			if (!others.some((item) => overlaps(item, spot))) return { x, y };
		}
	}
	return { x: left, y: top };
}

// An index card's height for `text` at `width`, before the board measures it: about 7 px a
// character inside the card's padding, and 20 px a line.
export function noteHeight(text: string, width: number): number {
	const perLine = Math.floor((width - 44) / 7);
	const lines = text
		.split("\n")
		.reduce(
			(count, line) => count + Math.max(1, Math.ceil(line.length / perLine)),
			0,
		);
	return 24 + 20 * lines;
}

// Adds `text` as an index card inside the character's frame, marked as kept from an interview.
// It belongs to them by where it is, like any card placed in the frame.
export function keepAsNote(
	store: BoardStore,
	characterId: string,
	text: string,
): string | null {
	const items = store.getItems();
	const frame = items.find(
		(item): item is CharacterFrameDeskItem =>
			item.type === "character" && item.characterRef === characterId,
	);
	if (!frame) return null;
	const size = { w: NOTE_WIDTH, h: noteHeight(text, NOTE_WIDTH) };
	const spot = noteSpot(items, frame, size);
	return store.add({
		type: "text",
		...spot,
		...size,
		text,
		source: "interview",
	});
}
