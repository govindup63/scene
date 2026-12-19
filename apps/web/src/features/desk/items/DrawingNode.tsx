import { memo } from "react";
import { colorValue } from "../colors";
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
			<path
				d={strokePath(item.points)}
				style={{ fill: colorValue(item.color) }}
			/>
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
				className={`h-full w-full rounded-card border transition-[border-color,box-shadow] duration-press ${selected ? frameClass(true) : "border-transparent hover:border-rule-strong"}`}
			>
				<DrawingSvg item={item} className="h-full w-full overflow-visible" />
			</div>
		</>
	);
});
