// Makes the readme's screenshots smaller by storing them with a palette of at most 256 colours,
// which suits an interface of flat colours and costs a third of the size. Screenshots with
// photographs in them band in 256 colours, so those are saved as WebP instead. Only what Chromium's
// screenshots need: 8-bit RGB or RGBA, not interlaced.
import { deflateSync, inflateSync } from "node:zlib";

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
	let c = n;
	for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	return c >>> 0;
});

function crc32(bytes: Buffer) {
	let c = 0xffffffff;
	for (const byte of bytes) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer) {
	const length = Buffer.alloc(4);
	length.writeUInt32BE(data.length);
	const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(crc32(body));
	return Buffer.concat([length, body, crc]);
}

function decode(png: Buffer) {
	let offset = 8;
	let width = 0;
	let height = 0;
	let channels = 0;
	const idat: Buffer[] = [];
	while (offset < png.length) {
		const length = png.readUInt32BE(offset);
		const type = png.toString("ascii", offset + 4, offset + 8);
		const data = png.subarray(offset + 8, offset + 8 + length);
		if (type === "IHDR") {
			width = data.readUInt32BE(0);
			height = data.readUInt32BE(4);
			const colour = data[9];
			if (data[8] !== 8 || data[12] !== 0 || (colour !== 2 && colour !== 6))
				throw new Error("only 8-bit RGB or RGBA screenshots are supported");
			channels = colour === 6 ? 4 : 3;
		}
		if (type === "IDAT") idat.push(data);
		offset += 12 + length;
	}
	const raw = inflateSync(Buffer.concat(idat));
	const stride = width * channels;
	const pixels = Buffer.alloc(height * stride);
	for (let y = 0; y < height; y++) {
		const filter = raw[y * (stride + 1)];
		const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
		for (let x = 0; x < stride; x++) {
			const left = x >= channels ? (pixels[y * stride + x - channels] ?? 0) : 0;
			const up = y > 0 ? (pixels[(y - 1) * stride + x] ?? 0) : 0;
			const corner =
				y > 0 && x >= channels
					? (pixels[(y - 1) * stride + x - channels] ?? 0)
					: 0;
			let predictor = 0;
			if (filter === 1) predictor = left;
			else if (filter === 2) predictor = up;
			else if (filter === 3) predictor = (left + up) >> 1;
			else if (filter === 4) {
				const p = left + up - corner;
				const pa = Math.abs(p - left);
				const pb = Math.abs(p - up);
				const pc = Math.abs(p - corner);
				predictor = pa <= pb && pa <= pc ? left : pb <= pc ? up : corner;
			}
			pixels[y * stride + x] = ((line[x] ?? 0) + predictor) & 0xff;
		}
	}
	return { width, height, channels, pixels };
}

// Median cut over a histogram of colours at 5 bits a channel, weighted by how often each occurs.
function palette(histogram: Map<number, number>, size: number) {
	type Box = { colours: number[]; count: number; range: number };
	const channel = (key: number, c: number) => (key >> (10 - c * 5)) & 31;
	const boxes: Box[] = [
		{
			colours: [...histogram.keys()],
			count: [...histogram.values()].reduce((a, b) => a + b, 0),
			range: 31,
		},
	];
	while (boxes.length < size) {
		// The box whose pixels are both many and spread out: a flat interface colour is never
		// split, and the photographs on a board get colours of their own.
		boxes.sort((a, b) => b.count * b.range - a.count * a.range);
		const index = boxes.findIndex(
			(box) => box.colours.length > 1 && box.range > 0,
		);
		if (index < 0) break;
		const box = boxes.splice(index, 1)[0] as Box;
		let widest = 0;
		let range = -1;
		for (let c = 0; c < 3; c++) {
			const values = box.colours.map((key) => channel(key, c));
			const spread = Math.max(...values) - Math.min(...values);
			if (spread > range) {
				range = spread;
				widest = c;
			}
		}
		box.colours.sort((a, b) => channel(a, widest) - channel(b, widest));
		let running = 0;
		let split = 1;
		for (let i = 0; i < box.colours.length - 1; i++) {
			running += histogram.get(box.colours[i] as number) ?? 0;
			split = i + 1;
			if (running >= box.count / 2) break;
		}
		const a = box.colours.slice(0, split);
		const b = box.colours.slice(split);
		const make = (list: number[]): Box => {
			let range = 0;
			for (let c = 0; c < 3; c++) {
				const values = list.map((key) => channel(key, c));
				range = Math.max(range, Math.max(...values) - Math.min(...values));
			}
			return {
				colours: list,
				count: list.reduce((sum, key) => sum + (histogram.get(key) ?? 0), 0),
				range,
			};
		};
		boxes.push(make(a), make(b));
	}
	return boxes;
}

export function toPalettePng(png: Buffer): Buffer {
	const { width, height, channels, pixels } = decode(png);
	const keyAt = (i: number) =>
		(((pixels[i] ?? 0) >> 3) << 10) |
		(((pixels[i + 1] ?? 0) >> 3) << 5) |
		((pixels[i + 2] ?? 0) >> 3);
	const histogram = new Map<number, number>();
	// The exact average colour behind each 5-bit key, so flat interface colours stay exact.
	const sums = new Map<number, [number, number, number]>();
	for (let i = 0; i < pixels.length; i += channels) {
		const key = keyAt(i);
		histogram.set(key, (histogram.get(key) ?? 0) + 1);
		const sum = sums.get(key) ?? [0, 0, 0];
		sum[0] += pixels[i] ?? 0;
		sum[1] += pixels[i + 1] ?? 0;
		sum[2] += pixels[i + 2] ?? 0;
		sums.set(key, sum);
	}
	const boxes = palette(histogram, 256);
	const colours: number[] = [];
	const lookup = new Map<number, number>();
	boxes.forEach((box, index) => {
		let r = 0;
		let g = 0;
		let b = 0;
		for (const key of box.colours) {
			const sum = sums.get(key) ?? [0, 0, 0];
			r += sum[0];
			g += sum[1];
			b += sum[2];
			lookup.set(key, index);
		}
		colours.push(
			Math.round(r / box.count),
			Math.round(g / box.count),
			Math.round(b / box.count),
		);
	});
	const raw = Buffer.alloc(height * (width + 1));
	for (let y = 0; y < height; y++) {
		raw[y * (width + 1)] = 0;
		for (let x = 0; x < width; x++)
			raw[y * (width + 1) + 1 + x] =
				lookup.get(keyAt((y * width + x) * channels)) ?? 0;
	}
	const header = Buffer.alloc(13);
	header.writeUInt32BE(width, 0);
	header.writeUInt32BE(height, 4);
	header[8] = 8;
	header[9] = 3;
	return Buffer.concat([
		SIGNATURE,
		chunk("IHDR", header),
		chunk("PLTE", Buffer.from(colours)),
		chunk("IDAT", deflateSync(raw, { level: 9 })),
		chunk("IEND", Buffer.alloc(0)),
	]);
}
