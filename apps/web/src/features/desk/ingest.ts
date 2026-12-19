import { errorMessage } from "../../components/ui";
import { isApiError } from "../../lib/api";
import type { UploadedFile } from "../../lib/api-types";
import { type BoardStore, DEFAULT_SIZE, type FileItemType } from "./store";

type Point = { x: number; y: number };

const GAP = 24;
const MAX_IMAGE_SIDE = 360;

export function itemTypeForMime(mime: string): FileItemType {
	if (mime.startsWith("image/")) return "image";
	if (mime.startsWith("audio/")) return "audio";
	return "attachment";
}

export function parseWebAddress(text: string): URL | null {
	const value = text.trim();
	if (!value || /\s/.test(value)) return null;
	const candidate = /^www\./i.test(value) ? `https://${value}` : value;
	if (!/^https?:\/\//i.test(candidate)) return null;
	try {
		const url = new URL(candidate);
		return url.host ? url : null;
	} catch {
		return null;
	}
}

export function linkTitle(url: URL): string {
	return url.hostname.replace(/^www\./i, "");
}

export function ingestText(store: BoardStore, text: string, at: Point) {
	const url = parseWebAddress(text);
	if (url) {
		return store.add({
			type: "link",
			x: at.x,
			y: at.y,
			url: url.href,
			title: linkTitle(url),
		});
	}
	return store.add({ type: "text", x: at.x, y: at.y, text });
}

export function formatMegabytes(bytes: number): string {
	const mb = bytes / (1024 * 1024);
	return Number.isInteger(mb) ? String(mb) : mb.toFixed(1);
}

export async function imageSize(
	file: File,
): Promise<{ width: number; height: number }> {
	const bitmap = await createImageBitmap(file);
	const size = { width: bitmap.width, height: bitmap.height };
	bitmap.close();
	return size;
}

function fitImage(size: { width: number; height: number } | null) {
	if (!size || size.width <= 0 || size.height <= 0) return DEFAULT_SIZE.image;
	const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(size.width, size.height));
	return {
		w: Math.round(size.width * scale),
		h: Math.round(size.height * scale),
	};
}

export interface IngestDeps {
	store: BoardStore;
	upload: (file: File) => Promise<UploadedFile>;
	// Called when a file is over the server's upload limit; the message names the limit in MB.
	onTooLarge: (message: string) => void;
	onError: (message: string) => void;
	measureImage?: (file: File) => Promise<{ width: number; height: number }>;
}

// Uploads files one after another and lays the items out from where they were dropped: in a
// row, wrapping into a roughly square grid when several arrive at once, each row as tall as its
// tallest item. A failed upload leaves nothing on the board and no gap.
export async function ingestFiles(
	files: File[],
	at: Point,
	{ store, upload, onTooLarge, onError, measureImage = imageSize }: IngestDeps,
) {
	const columns = Math.ceil(Math.sqrt(files.length));
	let placed = 0;
	let x = at.x;
	let y = at.y;
	let rowHeight = 0;
	for (const file of files) {
		let result: UploadedFile;
		try {
			result = await upload(file);
		} catch (error) {
			if (isApiError(error, "file_too_large")) {
				const limit = error.maxBytes
					? ` The limit is ${formatMegabytes(error.maxBytes)} MB.`
					: "";
				onTooLarge(`"${file.name}" is too large to upload.${limit}`);
			} else {
				onError(`Could not upload "${file.name}". ${errorMessage(error)}`);
			}
			continue;
		}
		const type = itemTypeForMime(result.mime);
		let size = DEFAULT_SIZE[type];
		if (type === "image") {
			size = fitImage(await measureImage(file).catch(() => null));
		}
		if (placed > 0 && placed % columns === 0) {
			x = at.x;
			y += rowHeight + GAP;
			rowHeight = 0;
		}
		store.add({
			type,
			x,
			y,
			...size,
			fileId: result.id,
			fileName: result.name,
			mime: result.mime,
		});
		x += size.w + GAP;
		rowHeight = Math.max(rowHeight, size.h);
		placed++;
	}
}
