import { arrowBounds, type Point, type Rect, resolveArrow } from "./arrows";
import type { DeskNode } from "./items/types";
import type { DeskItem, Geometry } from "./store";

// Character frames sit behind other items. Only their label and resize handles take the pointer,
// so items inside a frame stay clickable and a drag inside it selects as it does on the pane.
const FRAME_NODE = { zIndex: -1, style: { pointerEvents: "none" as const } };

// Arrows sit over items, and only their line and end handles take the pointer, so the items
// they touch stay clickable through the arrow's box.
const ARROW_NODE = { zIndex: 1, style: { pointerEvents: "none" as const } };

function nodeExtras(item: DeskItem) {
	if (item.type === "character") return FRAME_NODE;
	if (item.type !== "arrow") return {};
	// Only an arrow with both ends free moves as a whole.
	const attached = item.from.itemId !== null || item.to.itemId !== null;
	return { ...ARROW_NODE, draggable: attached ? false : undefined };
}

// Builds React Flow nodes from board items, reusing the previous node object when its item has
// not changed so memoised node components skip rendering. While a node is being dragged or
// resized locally, its on-screen geometry wins over the stored one until the gesture ends.
export function syncNodes(
	previous: DeskNode[],
	items: DeskItem[],
	nodeTypes: Record<string, unknown>,
	select: ReadonlySet<string> = new Set(),
): DeskNode[] {
	const byId = new Map(previous.map((node) => [node.id, node]));
	const selecting = select.size > 0;
	const next: DeskNode[] = [];
	for (const item of items) {
		if (!(item.type in nodeTypes)) continue;
		const node = byId.get(item.id);
		const selected = selecting
			? select.has(item.id)
			: (node?.selected ?? false);
		if (node && node.data.item === item && node.selected === selected) {
			next.push(node);
			continue;
		}
		const geometry =
			node && (node.dragging || node.resizing)
				? { position: node.position, width: node.width, height: node.height }
				: {
						position: { x: item.x, y: item.y },
						width: item.w,
						// Notes grow with their text, so their height is measured, not set. The
						// initial height lets React Flow show a new note before measuring it.
						height: item.type === "text" ? undefined : item.h,
						initialHeight: item.h,
					};
		next.push({
			...node,
			id: item.id,
			type: item.type,
			data: { item },
			selected,
			...geometry,
			...nodeExtras(item),
		});
	}
	return next;
}

// Notes get their height back from their content once a resize ends.
export function releaseTextHeights(nodes: DeskNode[]): DeskNode[] {
	let changed = false;
	const next = nodes.map((node) => {
		if (node.type !== "text" || node.resizing || node.height === undefined)
			return node;
		changed = true;
		return { ...node, height: undefined };
	});
	return changed ? next : nodes;
}

type Change =
	| {
			type: "position";
			id: string;
			position?: { x: number; y: number };
			dragging?: boolean;
	  }
	| { type: string; id: string };

// Positions are written to the board once, when a drag or keyboard move ends.
export function finishedMoves(changes: Iterable<Change>): Geometry[] {
	const moves: Geometry[] = [];
	for (const change of changes) {
		if (
			change.type === "position" &&
			"position" in change &&
			change.position &&
			change.dragging === false
		) {
			moves.push({
				id: change.id,
				x: Math.round(change.position.x),
				y: Math.round(change.position.y),
			});
		}
	}
	return moves;
}

// Items' rectangles as shown on the board: a note's height is measured, and a node being dragged
// or resized is where the pointer has it, not where the board last stored it.
export function nodeRects(nodes: DeskNode[]): Map<string, Rect> {
	const rects = new Map<string, Rect>();
	for (const node of nodes) {
		const item = node.data.item;
		if (item.type === "arrow") continue;
		rects.set(node.id, {
			x: node.position.x,
			y: node.position.y,
			w: node.measured?.width ?? node.width ?? item.w,
			h: node.measured?.height ?? node.height ?? item.h,
		});
	}
	return rects;
}

function samePoint(a: Point | undefined, b: Point): boolean {
	return a !== undefined && a.x === b.x && a.y === b.y;
}

// Places each arrow node from the items it is attached to as they are shown now, so an arrow
// follows an item during a drag or resize, before the move is stored. A free arrow being
// dragged takes its ends along with it.
export function layoutArrows(nodes: DeskNode[]): DeskNode[] {
	if (!nodes.some((node) => node.data.item.type === "arrow")) return nodes;
	const rects = nodeRects(nodes);
	let changed = false;
	const next = nodes.map((node) => {
		const item = node.data.item;
		if (item.type !== "arrow") return node;
		let ends: { from: Point; to: Point };
		if (node.dragging) {
			const dx = node.position.x - item.x;
			const dy = node.position.y - item.y;
			ends = {
				from: { x: item.from.x + dx, y: item.from.y + dy },
				to: { x: item.to.x + dx, y: item.to.y + dy },
			};
		} else {
			ends = resolveArrow(item.from, item.to, (id) => rects.get(id));
		}
		const bounds = arrowBounds(ends.from, ends.to);
		if (
			samePoint(node.data.ends?.from, ends.from) &&
			samePoint(node.data.ends?.to, ends.to) &&
			node.position.x === bounds.x &&
			node.position.y === bounds.y &&
			node.width === bounds.w &&
			node.height === bounds.h
		)
			return node;
		changed = true;
		return {
			...node,
			position: { x: bounds.x, y: bounds.y },
			width: bounds.w,
			height: bounds.h,
			data: { item, ends },
		};
	});
	return changed ? next : nodes;
}
