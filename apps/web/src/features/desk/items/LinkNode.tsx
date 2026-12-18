import { memo, useState } from "react";
import { useDesk } from "../context";
import type { LinkDeskItem } from "../store";
import { cardClass, frameClass, ItemResizer } from "./ItemResizer";
import type { DeskNodeProps } from "./types";

// The title is kept locally while typing and written once on Enter or blur.
export function LinkTitle({
	item,
	editable,
	className = "",
}: {
	item: LinkDeskItem;
	editable: boolean;
	className?: string;
}) {
	const { store, canEdit } = useDesk();
	const [draft, setDraft] = useState<string | null>(null);
	if (!canEdit) {
		return <p className={`truncate font-medium ${className}`}>{item.title}</p>;
	}
	function commit() {
		if (draft === null) return;
		const title = draft.trim() || new URL(item.url).hostname;
		if (title !== item.title) store.update(item.id, { title });
		setDraft(null);
	}
	return (
		<input
			aria-label="Link title"
			value={draft ?? item.title}
			readOnly={!editable}
			onChange={(event) => setDraft(event.target.value)}
			onBlur={commit}
			onKeyDown={(event) => {
				if (event.key === "Enter") event.currentTarget.blur();
				if (event.key === "Escape") {
					setDraft(null);
					event.currentTarget.blur();
				}
			}}
			className={`w-full truncate bg-transparent font-medium outline-none ${editable ? "nodrag nopan" : "pointer-events-none"} ${className}`}
		/>
	);
}

export function LinkAddress({ url }: { url: string }) {
	return (
		<a
			href={url}
			target="_blank"
			rel="noopener noreferrer"
			className="nodrag nopan block truncate text-sm text-accent underline underline-offset-2"
		>
			{url}
		</a>
	);
}

export const LinkNode = memo(function LinkNode({
	id,
	data,
	selected,
}: DeskNodeProps) {
	const item = data.item;
	if (item.type !== "link") return null;
	return (
		<>
			<ItemResizer id={id} selected={selected} minWidth={160} minHeight={64} />
			<div
				className={`${cardClass} ${frameClass(selected)} flex flex-col justify-center gap-1 px-3 py-2`}
			>
				<LinkTitle item={item} editable={selected} />
				<LinkAddress url={item.url} />
			</div>
		</>
	);
});
