import type { ArrowEnd } from "@scene/shared";
import { useReactFlow, useViewportStore } from "@xyflow/react";
import { type PointerEvent, useState } from "react";
import {
	arrowPath,
	itemAt,
	type Point,
	type Rect,
	resolveArrow,
} from "./arrows";
import { colorValue } from "./colors";
import type { DeskNode } from "./items/types";
import { nodeRects } from "./nodes";

// A press that moves less than this many screen pixels is a click, and draws nothing.
const MIN_DRAG = 4;

// Outlines the item an arrow end will attach to.
export function TargetOutline({ rect, zoom }: { rect: Rect; zoom: number }) {
	const pad = 4 / zoom;
	return (
		<rect
			data-testid="arrow-target"
			x={rect.x - pad}
			y={rect.y - pad}
			width={rect.w + pad * 2}
			height={rect.h + pad * 2}
			rx={6 / zoom}
			fill="none"
			stroke="var(--color-ink)"
			strokeWidth={2}
			strokeDasharray="6 4"
			vectorEffect="non-scaling-stroke"
		/>
	);
}

type Draft = {
	from: ArrowEnd;
	to: ArrowEnd;
	screen: Point;
	moved: boolean;
	rects: Map<string, Rect>;
};

// Captures presses over the board while the arrow tool is active. A press on an item attaches
// that end to it, and so does letting go over an item; on empty board the end stays free.
export function ArrowLayer({
	color,
	onArrow,
}: {
	color: string;
	onArrow: (from: ArrowEnd, to: ArrowEnd) => void;
}) {
	const { screenToFlowPosition, getNodes } = useReactFlow<DeskNode>();
	const [x, y, zoom] = useViewportStore((state) => state.transform);
	const [draft, setDraft] = useState<Draft | null>(null);
	const [hover, setHover] = useState<Rect | null>(null);

	function flowPoint(event: PointerEvent) {
		return screenToFlowPosition({ x: event.clientX, y: event.clientY });
	}

	function onPointerDown(event: PointerEvent<HTMLDivElement>) {
		if (event.button !== 0) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		const rects = nodeRects(getNodes());
		const point = flowPoint(event);
		const end = { itemId: itemAt(point, rects), ...point };
		setHover(null);
		setDraft({
			from: end,
			to: { ...end, itemId: null },
			screen: { x: event.clientX, y: event.clientY },
			moved: false,
			rects,
		});
	}

	function onPointerMove(event: PointerEvent<HTMLDivElement>) {
		const point = flowPoint(event);
		if (!draft) {
			const rects = nodeRects(getNodes());
			const id = itemAt(point, rects);
			setHover(id === null ? null : (rects.get(id) ?? null));
			return;
		}
		const moved =
			draft.moved ||
			Math.hypot(
				event.clientX - draft.screen.x,
				event.clientY - draft.screen.y,
			) >= MIN_DRAG;
		setDraft({
			...draft,
			moved,
			to: { itemId: itemAt(point, draft.rects, draft.from.itemId), ...point },
		});
	}

	function finish() {
		if (!draft) return;
		setDraft(null);
		if (!draft.moved) return;
		const ends = resolveArrow(draft.from, draft.to, (id) =>
			draft.rects.get(id),
		);
		onArrow(
			{ itemId: draft.from.itemId, ...ends.from },
			{ itemId: draft.to.itemId, ...ends.to },
		);
	}

	const ends =
		draft?.moved &&
		resolveArrow(draft.from, draft.to, (id) => draft.rects.get(id));
	const targets = draft
		? [draft.from.itemId, draft.to.itemId].flatMap((id) => {
				const rect = id === null ? undefined : draft.rects.get(id);
				return rect ? [rect] : [];
			})
		: hover
			? [hover]
			: [];

	return (
		<div
			data-testid="arrow-layer"
			className="absolute inset-0 z-sticky cursor-crosshair touch-none"
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={finish}
			onPointerCancel={() => setDraft(null)}
			onPointerLeave={() => setHover(null)}
		>
			<svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
				<title>Arrow in progress</title>
				<g transform={`translate(${x} ${y}) scale(${zoom})`}>
					{targets.map((rect) => (
						<TargetOutline
							key={`${rect.x},${rect.y},${rect.w},${rect.h}`}
							rect={rect}
							zoom={zoom}
						/>
					))}
					{ends ? (
						<path
							d={arrowPath(ends.from, ends.to)}
							fill="none"
							style={{ stroke: colorValue(color) }}
							strokeWidth={2}
							strokeLinecap="round"
							strokeLinejoin="round"
						/>
					) : null}
				</g>
			</svg>
		</div>
	);
}
