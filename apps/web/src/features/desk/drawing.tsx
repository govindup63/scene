import type { DrawingPoint } from "@scene/shared";
import { useReactFlow } from "@xyflow/react";
import { getStroke } from "perfect-freehand";
import { type PointerEvent, useRef, useState } from "react";

export const STROKE_SIZE = 6;

export const DRAW_COLORS = [
	{ name: "Ink", value: "#1d1b18" },
	{ name: "Rust", value: "#8c3b2b" },
	{ name: "Blue", value: "#2f5f8a" },
	{ name: "Green", value: "#4d7a3a" },
	{ name: "Ochre", value: "#c08a1e" },
] as const;

const MOUSE_PRESSURE = 0.5;

function hasRealPressure(points: DrawingPoint[]) {
	return points.some(([, , pressure]) => pressure !== MOUSE_PRESSURE);
}

export function strokePath(points: DrawingPoint[], size = STROKE_SIZE): string {
	const outline = getStroke(points, {
		size,
		thinning: 0.5,
		smoothing: 0.5,
		streamline: 0.5,
		simulatePressure: !hasRealPressure(points),
	});
	const first = outline[0];
	if (!first) return "";
	const parts = [`M${first[0].toFixed(2)},${first[1].toFixed(2)}`];
	for (let i = 0; i < outline.length; i++) {
		const a = outline[i];
		const b = outline[(i + 1) % outline.length];
		if (!a || !b) continue;
		parts.push(
			`Q${a[0].toFixed(2)},${a[1].toFixed(2)} ${((a[0] + b[0]) / 2).toFixed(2)},${((a[1] + b[1]) / 2).toFixed(2)}`,
		);
	}
	parts.push("Z");
	return parts.join(" ");
}

// Turns a stroke in board coordinates into a drawing item whose points are relative to its origin.
export function strokeToItem(points: DrawingPoint[], color: string) {
	if (points.length === 0) return null;
	const xs = points.map(([x]) => x);
	const ys = points.map(([, y]) => y);
	const minX = Math.min(...xs);
	const minY = Math.min(...ys);
	const x = minX - STROKE_SIZE;
	const y = minY - STROKE_SIZE;
	return {
		type: "drawing" as const,
		x,
		y,
		w: Math.max(...xs) - minX + STROKE_SIZE * 2,
		h: Math.max(...ys) - minY + STROKE_SIZE * 2,
		color,
		points: points.map(
			([px, py, pressure]): DrawingPoint => [px - x, py - y, pressure],
		),
	};
}

// The drawing's natural size: its points were stored with STROKE_SIZE padding on every side.
export function drawingViewBox(points: DrawingPoint[]): string {
	const width = Math.max(0, ...points.map(([x]) => x)) + STROKE_SIZE;
	const height = Math.max(0, ...points.map(([, y]) => y)) + STROKE_SIZE;
	return `0 0 ${width} ${height}`;
}

// Captures pointer strokes over the board while the draw tool is active. Rendered inside React
// Flow at the renderer's z-index, so it sits over the items but under the tool panels.
export function DrawingLayer({
	color,
	onStroke,
}: {
	color: string;
	onStroke: (points: DrawingPoint[]) => void;
}) {
	const { screenToFlowPosition, getZoom } = useReactFlow();
	const layer = useRef<HTMLDivElement>(null);
	const flowPoints = useRef<DrawingPoint[]>([]);
	const [screenPoints, setScreenPoints] = useState<DrawingPoint[] | null>(null);

	function pointsFrom(event: PointerEvent<HTMLDivElement>) {
		const rect = layer.current?.getBoundingClientRect();
		const native = event.nativeEvent;
		const events =
			typeof native.getCoalescedEvents === "function"
				? native.getCoalescedEvents()
				: [];
		const source = events.length > 0 ? events : [native];
		return source.map((e) => {
			const pressure = e.pointerType === "pen" ? e.pressure : MOUSE_PRESSURE;
			const flow = screenToFlowPosition({ x: e.clientX, y: e.clientY });
			return {
				flow: [flow.x, flow.y, pressure] as DrawingPoint,
				screen: [
					e.clientX - (rect?.left ?? 0),
					e.clientY - (rect?.top ?? 0),
					pressure,
				] as DrawingPoint,
			};
		});
	}

	function onPointerDown(event: PointerEvent<HTMLDivElement>) {
		if (event.button !== 0) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		const next = pointsFrom(event);
		flowPoints.current = next.map((p) => p.flow);
		setScreenPoints(next.map((p) => p.screen));
	}

	function onPointerMove(event: PointerEvent<HTMLDivElement>) {
		if (!screenPoints) return;
		const next = pointsFrom(event);
		flowPoints.current = [...flowPoints.current, ...next.map((p) => p.flow)];
		setScreenPoints((current) => [
			...(current ?? []),
			...next.map((p) => p.screen),
		]);
	}

	function finish() {
		if (!screenPoints) return;
		setScreenPoints(null);
		const points = flowPoints.current;
		flowPoints.current = [];
		if (points.length > 0) onStroke(points);
	}

	return (
		<div
			ref={layer}
			data-testid="drawing-layer"
			className="absolute inset-0 z-[4] cursor-crosshair touch-none"
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={finish}
			onPointerCancel={finish}
		>
			{screenPoints ? (
				<svg className="pointer-events-none absolute inset-0 h-full w-full">
					<title>Stroke in progress</title>
					<path
						d={strokePath(screenPoints, STROKE_SIZE * getZoom())}
						fill={color}
					/>
				</svg>
			) : null}
		</div>
	);
}
