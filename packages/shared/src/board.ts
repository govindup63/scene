export const BOARD_ITEM_TYPES = [
	"text",
	"image",
	"audio",
	"drawing",
	"link",
	"attachment",
	"character",
] as const;
export type BoardItemType = (typeof BOARD_ITEM_TYPES)[number];

export type DrawingPoint = [x: number, y: number, pressure: number];

interface ItemBase {
	id: string;
	x: number;
	y: number;
	w: number;
	h: number;
	order: number;
}

interface OwnedItem extends ItemBase {
	characterId: string | null;
}

// In the Yjs document `text` is a Y.Text; this type describes the item with text flattened, as
// it appears in archives and in plain snapshots.
export interface TextItem extends OwnedItem {
	type: "text";
	text: string;
}

export interface FileItem extends OwnedItem {
	type: "image" | "audio" | "attachment";
	fileId: string;
	fileName: string;
	mime: string;
}

export interface LinkItem extends OwnedItem {
	type: "link";
	url: string;
	title: string;
}

export interface DrawingItem extends OwnedItem {
	type: "drawing";
	points: DrawingPoint[];
	color: string;
}

export interface CharacterFrameItem extends ItemBase {
	type: "character";
	characterRef: string;
}

export type BoardItem =
	TextItem | FileItem | LinkItem | DrawingItem | CharacterFrameItem;
