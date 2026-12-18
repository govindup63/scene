import { createReadStream } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { Readable } from "node:stream";

export interface Storage {
	put: (key: string, bytes: Uint8Array) => Promise<void>;
	get: (
		key: string,
		range?: { start: number; end: number },
	) => ReadableStream<Uint8Array>;
	remove: (key: string) => Promise<void>;
}

export function createLocalStorage(root: string): Storage {
	const base = resolve(root);
	const pathOf = (key: string) => {
		const path = resolve(base, key);
		if (!path.startsWith(base + sep)) throw new Error(`bad storage key ${key}`);
		return path;
	};
	return {
		async put(key, bytes) {
			const path = pathOf(key);
			await mkdir(dirname(path), { recursive: true });
			await writeFile(path, bytes);
		},
		get(key, range) {
			const stream = createReadStream(pathOf(key), range);
			return Readable.toWeb(stream) as ReadableStream<Uint8Array>;
		},
		async remove(key) {
			await rm(pathOf(key), { recursive: true, force: true });
		},
	};
}
