import { memo, useRef, useState } from "react";
import { api } from "../../../lib/api";
import { useDesk } from "../context";
import { ImageViewer } from "./ImageViewer";
import { frameClass, ItemResizer } from "./ItemResizer";
import type { DeskNodeProps } from "./types";

// The first click selects the image so it can be moved; a click on an image that was already
// selected (or any click for a viewer) opens it full size.
export const ImageNode = memo(function ImageNode({
	id,
	data,
	selected,
}: DeskNodeProps) {
	const { canEdit } = useDesk();
	const [open, setOpen] = useState(false);
	const selectedAtPress = useRef(false);
	const item = data.item;
	if (item.type !== "image") return null;
	const src = api.files.url(item.fileId);
	return (
		<>
			<ItemResizer id={id} selected={selected} keepAspectRatio minWidth={60} />
			<div
				className={`h-full w-full overflow-hidden rounded-md border bg-sheet shadow-sm ${frameClass(selected)}`}
			>
				<button
					type="button"
					aria-label={`View ${item.fileName} full size`}
					className="block h-full w-full cursor-zoom-in"
					onPointerDown={() => {
						selectedAtPress.current = selected;
					}}
					onClick={() => {
						if (!canEdit || selectedAtPress.current) setOpen(true);
					}}
				>
					<img
						src={src}
						alt={item.fileName}
						draggable={false}
						loading="lazy"
						className="h-full w-full object-cover"
					/>
				</button>
			</div>
			<ImageViewer
				src={src}
				name={item.fileName}
				open={open}
				onOpenChange={setOpen}
			/>
		</>
	);
});
