import type { DeskNode } from "./items/types";
import type { DeskItem, Geometry } from "./store";

// Character frames sit behind other items. Only their label and resize handles take the pointer,
// so items inside a frame stay clickable and a drag inside it selects as it does on the pane.
const FRAME_NODE = { zIndex: -1, style: { pointerEvents: "none" as const } };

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
			...(item.type === "character" ? FRAME_NODE : {}),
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
