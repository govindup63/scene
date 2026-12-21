import { memo, useEffect, useRef } from "react";
import { CardMark } from "../../reader/desk/marks";
import { revisionName, revisionValue } from "../colors";
import { useDesk } from "../context";
import type { TextDeskItem } from "../store";
import { BoundTextarea } from "./BoundTextarea";
import { cardSurface, frameClass, ItemResizer } from "./ItemResizer";
import type { DeskNodeProps } from "./types";

export const noteClass = `relative w-full px-3 pt-3.5 pb-2.5 ${cardSurface}`;

// A note is an index card: a rule along its top edge in its tag colour.
export function NoteTag({ item }: { item: TextDeskItem }) {
	const name = revisionName(item.tag);
	return (
		<span
			aria-hidden
			data-tag={name}
			className="absolute inset-x-0 top-0 h-0.75"
			style={{ backgroundColor: revisionValue(name) }}
		/>
	);
}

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
				className={`${noteClass} ${frameClass(selected)}`}
				style={{ minHeight: item.h }}
			>
				<NoteTag item={item} />
				<CardMark source={item.source} />
				<BoundTextarea
					ref={textarea}
					text={item.text}
					label="Note"
					placeholder={canEdit ? "Type here" : undefined}
					readOnly={!canEdit}
					className={`text-body ${item.source ? "pr-5" : ""} ${editing ? "nodrag nopan cursor-text" : "pointer-events-none"}`}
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
