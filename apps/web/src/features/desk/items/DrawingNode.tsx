import { memo } from "react";
import { drawingViewBox, strokePath } from "../drawing";
import type { DrawingDeskItem } from "../store";
import { frameClass, ItemResizer } from "./ItemResizer";
import type { DeskNodeProps } from "./types";

export function DrawingSvg({
	item,
	className = "",
	width,
	height,
}: {
	item: DrawingDeskItem;
	className?: string;
	width?: number;
	height?: number;
}) {
	return (
		<svg
			width={width}
			height={height}
			viewBox={drawingViewBox(item.points)}
			preserveAspectRatio="none"
			className={className}
			role="img"
		>
			<title>Drawing</title>
			<path d={strokePath(item.points)} fill={item.color} />
		</svg>
	);
}

export const DrawingNode = memo(function DrawingNode({
	id,
	data,
	selected,
}: DeskNodeProps) {
	const item = data.item;
	if (item.type !== "drawing") return null;
	return (
		<>
			<ItemResizer id={id} selected={selected} minWidth={12} minHeight={12} />
			<div
				className={`h-full w-full rounded border border-dashed ${selected ? frameClass(true) : "border-transparent"}`}
			>
				<DrawingSvg item={item} className="h-full w-full overflow-visible" />
			</div>
		</>
	);
});
