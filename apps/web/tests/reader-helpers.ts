import type { ReaderEvent } from "@scene/shared";
import { vi } from "vitest";
import { type MockResponse, mockFetch } from "./helpers";

const encoder = new TextEncoder();

// A server-sent event stream the test writes to as it goes.
export function liveStream() {
	let controller!: ReadableStreamDefaultController<Uint8Array>;
	const body = new ReadableStream<Uint8Array>({
		start(c) {
			controller = c;
		},
	});
	return {
		body,
		send(event: ReaderEvent) {
			controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
		},
		close() {
			controller.close();
		},
		fail() {
			controller.error(new TypeError("network"));
		},
	};
}

export type LiveStream = ReturnType<typeof liveStream>;

export const readEvent: ReaderEvent = {
	type: "read",
	pages: 112,
	scenes: 40,
	boards: 3,
	images: 0,
	transcripts: 0,
	left_out: null,
};

export const doneEvent: ReaderEvent = {
	type: "done",
	usage: { inputTokens: 1000, outputTokens: 40 },
};

// A minimal IndexedDB: enough of open, object stores, get, put, and delete for the Reader's
// conversation store. jsdom has none.
export function fakeIndexedDB() {
	const databases = new Map<string, Map<string, Map<string, unknown>>>();
	function request<T>(run: () => T) {
		const req: {
			result?: T;
			error?: unknown;
			onsuccess?: (event: unknown) => void;
			onerror?: (event: unknown) => void;
		} = {};
		setTimeout(() => {
			try {
				req.result = run();
				req.onsuccess?.({ target: req });
			} catch (error) {
				req.error = error;
				req.onerror?.({ target: req });
			}
		}, 0);
		return req;
	}
	const factory = {
		open(name: string) {
			const req: {
				result?: unknown;
				onupgradeneeded?: (event: unknown) => void;
				onsuccess?: (event: unknown) => void;
				onerror?: (event: unknown) => void;
			} = {};
			setTimeout(() => {
				let stores = databases.get(name);
				const fresh = !stores;
				if (!stores) {
					stores = new Map();
					databases.set(name, stores);
				}
				const known = stores;
				req.result = {
					objectStoreNames: { contains: (store: string) => known.has(store) },
					createObjectStore: (store: string) => known.set(store, new Map()),
					transaction: (store: string) => {
						const rows = known.get(store);
						if (!rows) throw new Error(`no store ${store}`);
						return {
							objectStore: () => ({
								get: (key: string) =>
									request(() => structuredClone(rows.get(key))),
								put: (value: unknown, key: string) =>
									request(() => {
										rows.set(key, structuredClone(value));
										return key;
									}),
								delete: (key: string) =>
									request(() => {
										rows.delete(key);
									}),
							}),
						};
					},
					close: () => {},
				};
				if (fresh) req.onupgradeneeded?.({ target: req });
				req.onsuccess?.({ target: req });
			}, 0);
			return req;
		},
	};
	vi.stubGlobal("indexedDB", factory);
	return databases;
}

// Answers `POST /api/projects/:id/reader/ask` with a new live stream each time, and records
// each request body and signal. Other requests go to `routes`, as mockFetch reads them.
export function mockAsk(
	routes: Record<
		string,
		MockResponse | ((init: RequestInit) => MockResponse)
	> = {},
) {
	const fallback = mockFetch(routes);
	const calls: { body: unknown; signal: AbortSignal; stream: LiveStream }[] =
		[];
	const fetchMock = vi.fn(
		async (input: RequestInfo | URL, init?: RequestInit) => {
			const path = String(input);
			if (!path.endsWith("/reader/ask")) return fallback(input, init);
			const stream = liveStream();
			calls.push({
				body: JSON.parse(String(init?.body)),
				signal: init?.signal as AbortSignal,
				stream,
			});
			return new Response(stream.body, {
				headers: { "content-type": "text/event-stream" },
			});
		},
	);
	vi.stubGlobal("fetch", fetchMock);
	return calls;
}

// Node's own localStorage shadows jsdom's and is unavailable without a storage file.
export function memoryStorage(): Storage {
	const values = new Map<string, string>();
	return {
		get length() {
			return values.size;
		},
		clear: () => values.clear(),
		getItem: (key) => values.get(key) ?? null,
		key: (index) => [...values.keys()][index] ?? null,
		removeItem: (key) => {
			values.delete(key);
		},
		setItem: (key, value) => {
			values.set(key, String(value));
		},
	};
}
