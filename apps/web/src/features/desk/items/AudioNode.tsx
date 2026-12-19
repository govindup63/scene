import { memo } from "react";
import { AudioPlayer } from "./AudioPlayer";
import { cardBody, cardClass, frameClass, ItemResizer } from "./ItemResizer";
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
			<ItemResizer id={id} selected={selected} minWidth={160} minHeight={180} />
			<div className={`${cardClass} ${frameClass(selected)}`}>
				<AudioPlayer item={item} className={`h-full ${cardBody}`} />
			</div>
		</>
	);
});
