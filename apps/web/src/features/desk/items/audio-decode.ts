import { extractPeaks } from "../audio";

// Decoding holds the whole sound in memory, so larger files are not decoded and get a neutral
// waveform instead. 30 MB is about half an hour of 128 kbps MP3.
export const DECODE_LIMIT_BYTES = 30 * 1024 * 1024;
// Peaks need far less detail than playback, and a low rate keeps the decoded sound small.
const DECODE_RATE = 12_000;

export interface Decoded {
	peaks: number[];
	duration: number;
}

// One decode per file per page, so a card that is shown again, or shown twice, does not
// decode again.
const decoded = new Map<string, Promise<Decoded | null>>();

async function decode(url: string): Promise<Decoded | null> {
	const response = await fetch(url);
	if (!response.ok) return null;
	if (Number(response.headers.get("content-length")) > DECODE_LIMIT_BYTES) {
		await response.body?.cancel();
		return null;
	}
	const data = await response.arrayBuffer();
	if (data.byteLength > DECODE_LIMIT_BYTES) return null;
	const context = new OfflineAudioContext(1, 1, DECODE_RATE);
	const buffer = await context.decodeAudioData(data);
	const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
		buffer.getChannelData(i),
	);
	return { peaks: extractPeaks(channels), duration: buffer.duration };
}

// Resolves to null when the file cannot be fetched or decoded, or is over the limit.
export function decodePeaks(url: string): Promise<Decoded | null> {
	let pending = decoded.get(url);
	if (!pending) {
		pending = decode(url).catch(() => null);
		decoded.set(url, pending);
	}
	return pending;
}
