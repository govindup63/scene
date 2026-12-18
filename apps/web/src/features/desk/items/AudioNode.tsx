import { memo } from "react";
import { api } from "../../../lib/api";
import { cardClass, frameClass, ItemResizer } from "./ItemResizer";
import type { DeskNodeProps } from "./types";

export const AudioNode = memo(function AudioNode({
	id,
	data,
	selected,
}: DeskNodeProps) {
	const item = data.item;
	if (item.type !== "audio") return null;
	return (
		<>
			<ItemResizer id={id} selected={selected} minWidth={220} minHeight={96} />
			<div
				className={`${cardClass} ${frameClass(selected)} flex flex-col justify-center gap-2 p-3`}
			>
				<p className="truncate text-sm font-medium" title={item.fileName}>
					{item.fileName}
				</p>
				{/* biome-ignore lint/a11y/useMediaCaption: writers' own voice memos have no captions */}
				<audio
					controls
					preload="metadata"
					src={api.files.url(item.fileId)}
					className="nodrag nopan w-full"
				/>
			</div>
		</>
	);
});
