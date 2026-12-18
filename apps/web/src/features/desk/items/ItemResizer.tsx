import { NodeResizer } from "@xyflow/react";
import { useDesk } from "../context";

// Resize handles for a selected item. The new size is written to the board once, when the
// gesture ends.
export function ItemResizer({
	id,
	selected,
	keepAspectRatio = false,
	minWidth = 40,
	minHeight = 24,
}: {
	id: string;
	selected: boolean;
	keepAspectRatio?: boolean;
	minWidth?: number;
	minHeight?: number;
}) {
	const { store, canEdit } = useDesk();
	if (!canEdit) return null;
	return (
		<NodeResizer
			isVisible={selected}
			keepAspectRatio={keepAspectRatio}
			minWidth={minWidth}
			minHeight={minHeight}
			color="var(--color-accent)"
			onResizeEnd={(_event, params) => {
				store.setGeometry([
					{
						id,
						x: Math.round(params.x),
						y: Math.round(params.y),
						w: Math.round(params.width),
						h: Math.round(params.height),
					},
				]);
			}}
		/>
	);
}

export const cardClass =
	"h-full w-full overflow-hidden rounded-md border bg-sheet text-ink shadow-sm";

export function frameClass(selected: boolean) {
	return selected ? "border-accent" : "border-rule";
}
