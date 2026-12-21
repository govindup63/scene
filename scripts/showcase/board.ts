// Writes items straight into a board's live document, the same Yjs map the Desk reads, so every
// position and size on the showcase board is exact. The server checks the session cookie and the
// project role as it does for a browser.
import { createRequire } from "node:module";
import { boardDocName } from "../../packages/shared/src/docs";

const require = createRequire(
	new URL("../../apps/web/package.json", import.meta.url),
);
const Y = require("yjs") as typeof import("yjs");
const { HocuspocusProvider, HocuspocusProviderWebsocket } =
	require("@hocuspocus/provider") as typeof import("@hocuspocus/provider");

export type Rect = { x: number; y: number; w: number; h: number };
export type End = { itemId: string | null; x: number; y: number };

export type Item =
	| (Rect & { type: "text"; text: string; tag?: string })
	| (Rect & {
			type: "image" | "audio";
			fileId: string;
			fileName: string;
			mime: string;
	  })
	| (Rect & { type: "link"; url: string; title: string })
	| (Rect & {
			type: "drawing";
			points: [number, number, number][];
			color: string;
	  })
	| (Rect & { type: "character"; characterRef: string });

const ARROW_GAP = 8;
const ARROW_PAD = 16;

function centre(rect: Rect) {
	return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
}

// The same geometry the Desk uses (apps/web/src/features/desk/arrows.ts), so the stored ends and
// bounds match what the board would have written itself.
function borderPoint(rect: Rect, toward: { x: number; y: number }) {
	const c = centre(rect);
	const dx = toward.x - c.x;
	const dy = toward.y - c.y;
	const length = Math.hypot(dx, dy);
	if (length === 0) return c;
	const scale = Math.min(
		dx === 0 ? Number.POSITIVE_INFINITY : rect.w / 2 / Math.abs(dx),
		dy === 0 ? Number.POSITIVE_INFINITY : rect.h / 2 / Math.abs(dy),
	);
	return {
		x: c.x + dx * scale + (dx / length) * ARROW_GAP,
		y: c.y + dy * scale + (dy / length) * ARROW_GAP,
	};
}

function ownerOf(frames: (Rect & { characterRef: string })[], rect: Rect) {
	const c = centre(rect);
	let best: (Rect & { characterRef: string }) | null = null;
	for (const frame of frames) {
		const inside =
			c.x >= frame.x &&
			c.x <= frame.x + frame.w &&
			c.y >= frame.y &&
			c.y <= frame.y + frame.h;
		if (inside && (!best || frame.w * frame.h < best.w * best.h)) best = frame;
	}
	return best?.characterRef ?? null;
}

class CookieSocket extends WebSocket {
	static cookie = "";
	static origin = "";
	constructor(url: string) {
		// Bun's WebSocket takes request headers as a second argument.
		super(url, {
			headers: { cookie: CookieSocket.cookie, origin: CookieSocket.origin },
		} as unknown as string[]);
	}
}

// Replaces everything on the board with `items` (in reading order for the document view) and
// `arrows`, whose ends name items by their index in `items`. Returns the new item ids.
export async function writeBoard(
	baseUrl: string,
	cookie: string,
	boardId: string,
	items: Item[],
	arrows: { from: number | End; to: number | End; color: string }[],
): Promise<string[]> {
	CookieSocket.cookie = cookie;
	CookieSocket.origin = baseUrl;
	const doc = new Y.Doc();
	const socket = new HocuspocusProviderWebsocket({
		url: `${baseUrl.replace(/^http/, "ws")}/collab`,
		WebSocketPolyfill: CookieSocket,
	});
	const provider = new HocuspocusProvider({
		websocketProvider: socket,
		name: boardDocName(boardId),
		document: doc,
		token: "cookie",
	});
	provider.attach();
	await new Promise<void>((resolve, reject) => {
		const timer = setTimeout(
			() => reject(new Error("board sync timed out")),
			15000,
		);
		provider.on("synced", () => {
			clearTimeout(timer);
			resolve();
		});
		provider.on("authenticationFailed", ({ reason }: { reason: string }) =>
			reject(new Error(`board refused: ${reason}`)),
		);
	});

	const map = doc.getMap<InstanceType<typeof Y.Map<unknown>>>("items");
	const frames = items.flatMap((item) =>
		item.type === "character" ? [item] : [],
	);
	const ids = items.map(() => crypto.randomUUID());
	doc.transact(() => {
		for (const key of [...map.keys()]) map.delete(key);
		items.forEach((item, index) => {
			const id = ids[index] as string;
			const fields: Record<string, unknown> = {
				id,
				type: item.type,
				x: item.x,
				y: item.y,
				w: item.w,
				h: item.h,
				order: index,
			};
			if (item.type !== "character") fields.characterId = ownerOf(frames, item);
			switch (item.type) {
				case "text":
					fields.text = new Y.Text(item.text);
					if (item.tag) fields.tag = item.tag;
					break;
				case "image":
				case "audio":
					fields.fileId = item.fileId;
					fields.fileName = item.fileName;
					fields.mime = item.mime;
					break;
				case "link":
					fields.url = item.url;
					fields.title = item.title;
					break;
				case "drawing":
					fields.points = item.points;
					fields.color = item.color;
					break;
				case "character":
					fields.characterRef = item.characterRef;
					break;
			}
			const entry = new Y.Map<unknown>();
			for (const [key, value] of Object.entries(fields)) entry.set(key, value);
			map.set(id, entry);
		});
		for (const arrow of arrows) {
			const ends = [arrow.from, arrow.to].map((end) =>
				typeof end === "number"
					? { itemId: ids[end] as string, rect: items[end] as Rect }
					: { itemId: null, rect: { ...end, w: 0, h: 0 } },
			);
			const [a, b] = ends as [
				{ itemId: string | null; rect: Rect },
				{ itemId: string | null; rect: Rect },
			];
			const from = a.itemId
				? borderPoint(a.rect, centre(b.rect))
				: centre(a.rect);
			const to = b.itemId
				? borderPoint(b.rect, centre(a.rect))
				: centre(b.rect);
			const id = crypto.randomUUID();
			const entry = new Y.Map<unknown>();
			const fields: Record<string, unknown> = {
				id,
				type: "arrow",
				x: Math.min(from.x, to.x) - ARROW_PAD,
				y: Math.min(from.y, to.y) - ARROW_PAD,
				w: Math.abs(to.x - from.x) + ARROW_PAD * 2,
				h: Math.abs(to.y - from.y) + ARROW_PAD * 2,
				order: items.length + arrows.indexOf(arrow),
				characterId: null,
				from: { itemId: a.itemId, ...from },
				to: { itemId: b.itemId, ...to },
				color: arrow.color,
			};
			for (const [key, value] of Object.entries(fields)) entry.set(key, value);
			map.set(id, entry);
		}
	});

	// Wait until the server has every change, then leave.
	await new Promise<void>((resolve, reject) => {
		const timer = setTimeout(
			() => reject(new Error("board save timed out")),
			15000,
		);
		const check = () => {
			if (provider.unsyncedChanges === 0) {
				clearTimeout(timer);
				resolve();
			} else setTimeout(check, 100);
		};
		check();
	});
	provider.destroy();
	socket.destroy();
	return ids;
}
