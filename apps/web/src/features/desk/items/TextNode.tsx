import { memo, useEffect, useRef } from "react";
import { useDesk } from "../context";
import { BoundTextarea } from "./BoundTextarea";
import { frameClass, ItemResizer } from "./ItemResizer";
import type { DeskNodeProps } from "./types";

// An unselected note passes pointer events to the node so it can be selected and dragged; once
// selected, clicking into it edits the text and the padding frame stays a drag handle.
export const TextNode = memo(function TextNode({
	id,
	data,
	selected,
}: DeskNodeProps) {
	const { store, canEdit, focusId, clearFocus } = useDesk();
	const textarea = useRef<HTMLTextAreaElement>(null);
	const item = data.item;

	useEffect(() => {
		if (focusId !== id) return;
		textarea.current?.focus();
		clearFocus();
	}, [focusId, id, clearFocus]);

	if (item.type !== "text") return null;
	const editing = selected || focusId === id;
	return (
		<>
			<ItemResizer id={id} selected={selected} minWidth={80} />
			<div
				className={`w-full rounded-md border bg-sheet px-3 py-2 shadow-sm ${frameClass(selected)}`}
				style={{ minHeight: item.h }}
			>
				<BoundTextarea
					ref={textarea}
					text={item.text}
					label="Note"
					placeholder={canEdit ? "Type here" : undefined}
					readOnly={!canEdit}
					className={`text-base leading-relaxed ${editing ? "nodrag nopan cursor-text" : "pointer-events-none"}`}
					onChange={(value) => store.setText(id, value)}
					onBlur={() => {
						if (canEdit && item.text.toString().trim() === "")
							store.remove([id]);
					}}
				/>
			</div>
		</>
	);
});
