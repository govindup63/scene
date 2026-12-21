export const BOARD_ITEM_TYPES = [
	"text",
	"image",
	"audio",
	"drawing",
	"link",
	"attachment",
	"character",
	"arrow",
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
// `tag` is the note's revision colour name (Ink, Blue, Pink, Yellow, Green, Goldenrod, Salmon,
// Cherry). A note without one is tagged Ink.
// `source` marks a note the Reader made; `sourceItemId` is the audio item a transcript came from.
export interface TextItem extends OwnedItem {
	type: "text";
	text: string;
	tag?: string;
	source?: "transcript" | "interview" | "coverage";
	sourceItemId?: string;
}

// `description` and `describedBy` are set on images only: who wrote the description last.
export interface FileItem extends OwnedItem {
	type: "image" | "attachment";
	fileId: string;
	fileName: string;
	mime: string;
	description?: string;
	describedBy?: "reader" | "writer";
}

// `peaks` (from 0 to 1) and `duration` (seconds) are saved the first time the sound is decoded.
export interface AudioItem extends OwnedItem {
	type: "audio";
	fileId: string;
	fileName: string;
	mime: string;
	peaks?: number[];
	duration?: number;
}

export interface LinkItem extends OwnedItem {
	type: "link";
	url: string;
	title: string;
}

// `color` here and on arrows is a revision colour name. Boards from before the revision colours
// hold hex values, which clients show as the nearest revision colour.
export interface DrawingItem extends OwnedItem {
	type: "drawing";
	points: DrawingPoint[];
	color: string;
}

export interface CharacterFrameItem extends ItemBase {
	type: "character";
	characterRef: string;
}

// With `itemId` set the end is attached to that item, and `x`, `y` are its last known board
// position, used if the item is gone. With `itemId` null the end is free at `x`, `y`.
export interface ArrowEnd {
	itemId: string | null;
	x: number;
	y: number;
}

// `x`, `y`, `w`, `h` bound both ends. The arrowhead is at `to`.
export interface ArrowItem extends OwnedItem {
	type: "arrow";
	from: ArrowEnd;
	to: ArrowEnd;
	color: string;
}

export type BoardItem =
	| TextItem
	| FileItem
	| AudioItem
	| LinkItem
	| DrawingItem
	| CharacterFrameItem
	| ArrowItem;
