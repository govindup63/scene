import type { ArrowEnd } from "@scene/shared";

export type Point = { x: number; y: number };
export type Rect = Point & { w: number; h: number };
export type RectLookup = (id: string) => Rect | undefined;

// Space between an attached end and its item's border.
export const ARROW_GAP = 8;
// Room around the two ends for the arrowhead and the stroke.
const ARROW_PAD = 16;
export const ARROW_HEAD = 14;

export function centreOf(rect: Rect): Point {
	return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
}

// Where the straight line from the rectangle's centre towards `toward` leaves the rectangle,
// pushed `gap` further out along the line.
export function borderPoint(rect: Rect, toward: Point, gap = ARROW_GAP): Point {
	const centre = centreOf(rect);
	const dx = toward.x - centre.x;
	const dy = toward.y - centre.y;
	const length = Math.hypot(dx, dy);
	if (length === 0) return centre;
	const scale = Math.min(
		dx === 0 ? Number.POSITIVE_INFINITY : rect.w / 2 / Math.abs(dx),
		dy === 0 ? Number.POSITIVE_INFINITY : rect.h / 2 / Math.abs(dy),
	);
	return {
		x: centre.x + dx * scale + (dx / length) * gap,
		y: centre.y + dy * scale + (dy / length) * gap,
	};
}

// The two points an arrow is drawn between. An attached end aims at the other end's centre (its
// item's centre, or the free point) and sits on its own item's border; a free end, or one whose
// item is not there, stays at its stored point.
export function resolveArrow(
	from: ArrowEnd,
	to: ArrowEnd,
	rectOf: RectLookup,
): { from: Point; to: Point } {
	const fromRect = from.itemId === null ? undefined : rectOf(from.itemId);
	const toRect = to.itemId === null ? undefined : rectOf(to.itemId);
	const fromCentre = fromRect ? centreOf(fromRect) : { x: from.x, y: from.y };
	const toCentre = toRect ? centreOf(toRect) : { x: to.x, y: to.y };
	return {
		from: fromRect ? borderPoint(fromRect, toCentre) : fromCentre,
		to: toRect ? borderPoint(toRect, fromCentre) : toCentre,
	};
}

export function arrowBounds(from: Point, to: Point): Rect {
	const x = Math.min(from.x, to.x) - ARROW_PAD;
	const y = Math.min(from.y, to.y) - ARROW_PAD;
	return {
		x,
		y,
		w: Math.abs(to.x - from.x) + ARROW_PAD * 2,
		h: Math.abs(to.y - from.y) + ARROW_PAD * 2,
	};
}

// The item under `point`. Where items overlap the smallest wins, so a note inside a character
// frame is found before the frame.
export function itemAt(
	point: Point,
	rects: Map<string, Rect>,
	exclude?: string | null,
): string | null {
	let best: string | null = null;
	let bestArea = Number.POSITIVE_INFINITY;
	for (const [id, rect] of rects) {
		if (id === exclude) continue;
		if (
			point.x < rect.x ||
			point.x > rect.x + rect.w ||
			point.y < rect.y ||
			point.y > rect.y + rect.h
		)
			continue;
		const area = rect.w * rect.h;
		if (area < bestArea) {
			best = id;
			bestArea = area;
		}
	}
	return best;
}

// The straight line with an open arrowhead at `to`, as an SVG path.
export function arrowPath(from: Point, to: Point, head = ARROW_HEAD): string {
	const angle = Math.atan2(to.y - from.y, to.x - from.x);
	const wing = (turn: number) => ({
		x: to.x - head * Math.cos(angle + turn),
		y: to.y - head * Math.sin(angle + turn),
	});
	const left = wing(Math.PI / 6);
	const right = wing(-Math.PI / 6);
	const f = (p: Point) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`;
	return `M${f(from)} L${f(to)} M${f(left)} L${f(to)} L${f(right)}`;
}
