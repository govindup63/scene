// Conversations are kept in this browser's IndexedDB, one per person and project (and interviews
// one per person, project, and character), and are never sent anywhere except as the next
// question's history.
import type { Exchange } from "./conversation";

const DATABASE = "scene-reader";
const STORE = "conversations";

function settle<T>(request: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
	opening ??= new Promise<IDBDatabase>((resolve, reject) => {
		const request = indexedDB.open(DATABASE, 1);
		request.onupgradeneeded = () => {
			if (!request.result.objectStoreNames.contains(STORE))
				request.result.createObjectStore(STORE);
		};
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	}).catch((error: unknown) => {
		opening = null;
		throw error;
	});
	return opening;
}

async function store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
	const db = await open();
	return db.transaction(STORE, mode).objectStore(STORE);
}

export async function loadExchanges<T = Exchange>(key: string): Promise<T[]> {
	try {
		const saved = await settle<unknown>((await store("readonly")).get(key));
		return Array.isArray(saved) ? (saved as T[]) : [];
	} catch {
		// A browser without storage (private windows in some browsers) starts empty each time.
		return [];
	}
}

export async function saveExchanges<T = Exchange>(
	key: string,
	exchanges: T[],
): Promise<void> {
	try {
		const target = await store("readwrite");
		if (exchanges.length > 0) await settle(target.put(exchanges, key));
		else await settle(target.delete(key));
	} catch {
		// Not remembering is fine; the conversation stays on screen.
	}
}
