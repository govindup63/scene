import type { ArrowEnd } from "@scene/shared";
import { useReactFlow, useViewportStore } from "@xyflow/react";
import { memo, type PointerEvent, useState } from "react";
import { TargetOutline } from "../arrow-tool";
import {
	arrowPath,
	itemAt,
	type Point,
	type Rect,
	resolveArrow,
} from "../arrows";
import { colorValue } from "../colors";
import { useDesk } from "../context";
import { nodeRects } from "../nodes";
import type { DeskNode, DeskNodeProps } from "./types";

type EndDrag = {
	end: "from" | "to";
	moving: ArrowEnd;
	moved: boolean;
	rects: Map<string, Rect>;
};

const HIT_WIDTH = 16;
const HANDLE_RADIUS = 6;

// An arrow drawn in its node's box. Only the line (with a wide, invisible hit area) and the end
// handles take the pointer. Dragging a handle moves that end: let go over an item to attach it,
// over empty board to free it.
export const ArrowNode = memo(function ArrowNode({
	id,
	data,
	selected,
	width,
	height,
	positionAbsoluteX,
	positionAbsoluteY,
}: DeskNodeProps) {
	const { store, canEdit } = useDesk();
	const { screenToFlowPosition, getNodes } = useReactFlow<DeskNode>();
	const zoom = useViewportStore((state) => state.transform[2]);
	const [drag, setDrag] = useState<EndDrag | null>(null);
	const item = data.item;
	if (item.type !== "arrow") return null;

	const stored = { from: item.from, to: item.to };
	const ends = drag
		? resolveArrow(
				drag.end === "from" ? drag.moving : item.from,
				drag.end === "to" ? drag.moving : item.to,
				(itemId) => drag.rects.get(itemId),
			)
		: (data.ends ?? stored);
	const local = (point: Point) => ({
		x: point.x - positionAbsoluteX,
		y: point.y - positionAbsoluteY,
	});
	const from = local(ends.from);
	const to = local(ends.to);
	const path = arrowPath(from, to);
	const target =
		drag?.moving.itemId != null
			? drag.rects.get(drag.moving.itemId)
			: undefined;

	function start(end: "from" | "to", event: PointerEvent<SVGCircleElement>) {
		if (event.button !== 0 || item.type !== "arrow") return;
		event.stopPropagation();
		event.currentTarget.setPointerCapture(event.pointerId);
		setDrag({
			end,
			moving: item[end],
			moved: false,
			rects: nodeRects(getNodes()),
		});
	}

	function move(event: PointerEvent<SVGCircleElement>) {
		if (!drag || item.type !== "arrow") return;
		const point = screenToFlowPosition({ x: event.clientX, y: event.clientY });
		const other = drag.end === "from" ? item.to : item.from;
		setDrag({
			...drag,
			moved: true,
			moving: { itemId: itemAt(point, drag.rects, other.itemId), ...point },
		});
	}

	function finish() {
		if (!drag) return;
		setDrag(null);
		if (!drag.moved) return;
		store.setArrowEnd(id, drag.end, {
			itemId: drag.moving.itemId,
			...ends[drag.end],
		});
	}

	const handle = (end: "from" | "to", point: Point) => (
		<circle
			data-testid={`arrow-handle-${end}`}
			className="nodrag nopan cursor-move"
			cx={point.x}
			cy={point.y}
			r={HANDLE_RADIUS / zoom}
			fill="var(--color-raised)"
			stroke="var(--color-ink)"
			strokeWidth={2}
			vectorEffect="non-scaling-stroke"
			style={{ pointerEvents: "all" }}
			onPointerDown={(event) => start(end, event)}
			onPointerMove={move}
			onPointerUp={finish}
			onPointerCancel={() => setDrag(null)}
		/>
	);

	return (
		<svg
			width={width}
			height={height}
			className="overflow-visible"
			data-testid="arrow"
		>
			<title>Arrow</title>
			<path
				d={path}
				fill="none"
				stroke="transparent"
				strokeWidth={HIT_WIDTH}
				strokeLinecap="round"
				vectorEffect="non-scaling-stroke"
				style={{ pointerEvents: "stroke" }}
			/>
			{selected ? (
				<path
					d={path}
					fill="none"
					stroke="var(--color-mark)"
					strokeWidth={8}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			) : null}
			<path
				d={path}
				fill="none"
				style={{ stroke: colorValue(item.color) }}
				strokeWidth={2}
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
			{target ? (
				<TargetOutline rect={{ ...target, ...local(target) }} zoom={zoom} />
			) : null}
			{selected && canEdit ? (
				<>
					{handle("from", from)}
					{handle("to", to)}
				</>
			) : null}
		</svg>
	);
});
