import { crc32, deflateSync } from "node:zlib";
import type { Locator, Page } from "@playwright/test";

export interface TestFile {
	name: string;
	mimeType: string;
	buffer: Buffer;
}

function chunk(type: string, data: Buffer): Buffer {
	const length = Buffer.alloc(4);
	length.writeUInt32BE(data.length);
	const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(crc32(body));
	return Buffer.concat([length, body, crc]);
}

// A solid-colour RGB PNG.
export function pngFile(name: string, width = 240, height = 160): TestFile {
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header.writeUInt8(8, 8);
	header.writeUInt8(2, 9);
	const row = Buffer.concat([
		Buffer.from([0]),
		Buffer.alloc(width * 3, Buffer.from([180, 90, 60])),
	]);
	const pixels = Buffer.concat(Array.from({ length: height }, () => row));
	const buffer = Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk("IHDR", header),
		chunk("IDAT", deflateSync(pixels)),
		chunk("IEND", Buffer.alloc(0)),
	]);
	return { name, mimeType: "image/png", buffer };
}

// Half a second of silence as 8 kHz, 16-bit mono WAV.
export function wavFile(name: string): TestFile {
	const rate = 8000;
	const data = Buffer.alloc(rate);
	const header = Buffer.alloc(44);
	header.write("RIFF", 0, "ascii");
	header.writeUInt32LE(36 + data.length, 4);
	header.write("WAVE", 8, "ascii");
	header.write("fmt ", 12, "ascii");
	header.writeUInt32LE(16, 16);
	header.writeUInt16LE(1, 20);
	header.writeUInt16LE(1, 22);
	header.writeUInt32LE(rate, 24);
	header.writeUInt32LE(rate * 2, 28);
	header.writeUInt16LE(2, 32);
	header.writeUInt16LE(16, 34);
	header.write("data", 36, "ascii");
	header.writeUInt32LE(data.length, 40);
	return { name, mimeType: "audio/wav", buffer: Buffer.concat([header, data]) };
}

// Bytes no file-type sniffer recognises.
export function attachmentFile(name: string, size = 2048): TestFile {
	const buffer = Buffer.alloc(size, "scene ");
	return { name, mimeType: "application/octet-stream", buffer };
}

// Drops files on `target` at `position` (relative to its top-left corner), the way a drag from
// the desktop does.
export async function dropFiles(
	page: Page,
	target: Locator,
	files: TestFile[],
	position: { x: number; y: number },
) {
	const box = await target.boundingBox();
	if (!box) throw new Error("drop target is not on screen");
	const payload = files.map((file) => ({
		name: file.name,
		mimeType: file.mimeType,
		base64: file.buffer.toString("base64"),
	}));
	const dataTransfer = await page.evaluateHandle((items) => {
		const data = new DataTransfer();
		for (const item of items) {
			const bytes = Uint8Array.from(atob(item.base64), (c) => c.charCodeAt(0));
			data.items.add(new File([bytes], item.name, { type: item.mimeType }));
		}
		return data;
	}, payload);
	const point = { clientX: box.x + position.x, clientY: box.y + position.y };
	const pane = target.locator(".react-flow__pane");
	await pane.dispatchEvent("dragover", { dataTransfer, ...point });
	await pane.dispatchEvent("drop", { dataTransfer, ...point });
}
