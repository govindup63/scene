import { NodeResizer } from "@xyflow/react";
import { useEffect } from "react";
import { useDesk } from "../context";
import { resizeByKey } from "../nodes";

// Small square corner handles. The edges still resize, but the outline is drawn by the card.
const HANDLE = {
	width: 8,
	height: 8,
	borderRadius: 2,
	border: "1.5px solid var(--color-ink)",
	backgroundColor: "var(--color-raised)",
};
const LINE = { borderColor: "transparent" };

// Resize handles for a selected item. The new size is written to the board once, when the
// gesture ends. From the keyboard, Alt with an arrow key resizes the focused item (DESK_KEYS).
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
	useEffect(() => {
		if (!canEdit || !selected) return;
		function onKeyDown(event: KeyboardEvent) {
			if (!event.altKey || event.metaKey || event.ctrlKey) return;
			const node =
				event.target instanceof Element
					? event.target.closest(".react-flow__node")
					: null;
			if (node?.getAttribute("data-id") !== id) return;
			const item = store.get(id);
			if (!item) return;
			const size = resizeByKey(item, event.key, event.shiftKey, {
				minWidth,
				minHeight,
				keepAspectRatio,
			});
			if (!size) return;
			// Caught before React Flow, which would move the item on the same keys.
			event.preventDefault();
			event.stopPropagation();
			store.setGeometry([{ id, ...size }]);
		}
		document.addEventListener("keydown", onKeyDown, true);
		return () => document.removeEventListener("keydown", onKeyDown, true);
	}, [canEdit, selected, id, store, minWidth, minHeight, keepAspectRatio]);
	if (!canEdit) return null;
	return (
		<NodeResizer
			isVisible={selected}
			keepAspectRatio={keepAspectRatio}
			minWidth={minWidth}
			minHeight={minHeight}
			color="var(--color-ink)"
			handleStyle={HANDLE}
			lineStyle={LINE}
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

// Every item is this card, on the board and in document view.
export const cardSurface =
	"overflow-hidden rounded-card border bg-raised text-ink shadow-raised transition-[border-color,box-shadow] duration-press";

// On the board a card fills its node, with one hover state and one selection outline.
export const cardClass = `h-full w-full ${cardSurface}`;

// Link, attachment, and audio cards share this padding and type.
export const cardBody = "p-3 text-body";

// A field inside the card (a note's text, a link's title) draws the focus outline around the
// whole card, since the field itself has no border to carry it.
export function frameClass(selected: boolean) {
	return selected
		? "border-ink ring-1 ring-ink"
		: "border-rule hover:border-rule-strong has-[textarea:focus-visible,input:focus-visible]:outline-2 has-[textarea:focus-visible,input:focus-visible]:outline-offset-2 has-[textarea:focus-visible,input:focus-visible]:outline-ink";
}
