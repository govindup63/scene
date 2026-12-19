import { describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import {
	ingestFiles,
	ingestText,
	itemTypeForMime,
	linkTitle,
	parseWebAddress,
} from "../src/features/desk/ingest";
import { createBoardStore } from "../src/features/desk/store";
import { ApiError } from "../src/lib/api";
import type { UploadedFile } from "../src/lib/api-types";

function uploaded(file: File, mime = file.type): UploadedFile {
	return {
		id: `id-${file.name}`,
		name: file.name,
		mime,
		size: file.size,
		url: `/api/files/id-${file.name}`,
	};
}

function deps(upload: (file: File) => Promise<UploadedFile>) {
	const store = createBoardStore(new Y.Doc());
	return {
		store,
		upload: vi.fn(upload),
		onTooLarge: vi.fn(),
		onError: vi.fn(),
		measureImage: vi.fn(async () => ({ width: 800, height: 400 })),
	};
}

describe("file kinds", () => {
	it("maps detected mime types to item types, unknown kinds to attachments", () => {
		expect(itemTypeForMime("image/png")).toBe("image");
		expect(itemTypeForMime("image/jpeg")).toBe("image");
		expect(itemTypeForMime("audio/mpeg")).toBe("audio");
		expect(itemTypeForMime("audio/x-m4a")).toBe("audio");
		expect(itemTypeForMime("application/pdf")).toBe("attachment");
		expect(itemTypeForMime("application/octet-stream")).toBe("attachment");
		expect(itemTypeForMime("")).toBe("attachment");
	});
});

describe("web addresses", () => {
	it("accepts http and https addresses and bare www addresses", () => {
		expect(parseWebAddress("https://example.com/a?b=1")?.href).toBe(
			"https://example.com/a?b=1",
		);
		expect(parseWebAddress("  http://example.org  ")?.host).toBe("example.org");
		expect(parseWebAddress("www.example.net/x")?.href).toBe(
			"https://www.example.net/x",
		);
	});

	it("rejects other text and other schemes", () => {
		expect(parseWebAddress("rain on the roof")).toBeNull();
		expect(parseWebAddress("javascript:alert(1)")).toBeNull();
		expect(parseWebAddress("ftp://example.com")).toBeNull();
		expect(parseWebAddress("https://example.com and more")).toBeNull();
	});

	it("uses the host name without www as the default title", () => {
		expect(linkTitle(new URL("https://www.example.com/page"))).toBe(
			"example.com",
		);
		expect(linkTitle(new URL("https://news.example.org"))).toBe(
			"news.example.org",
		);
	});
});

describe("ingesting text", () => {
	it("turns a pasted address into a link card at the position", () => {
		const { store } = deps(async (f) => uploaded(f));
		ingestText(store, "https://www.example.com/house", { x: 10, y: 20 });
		expect(store.getItems()).toEqual([
			expect.objectContaining({
				type: "link",
				url: "https://www.example.com/house",
				title: "example.com",
				x: 10,
				y: 20,
				characterId: null,
			}),
		]);
	});

	it("turns other pasted text into a text item", () => {
		const { store } = deps(async (f) => uploaded(f));
		ingestText(store, "The fan turns slowly.", { x: 0, y: 0 });
		const [item] = store.getItems();
		expect(item?.type).toBe("text");
		if (item?.type === "text")
			expect(item.text.toString()).toBe("The fan turns slowly.");
	});
});

describe("ingesting files", () => {
	it("uploads each file and adds the matching item at the drop position", async () => {
		const d = deps(async (f) => uploaded(f));
		const image = new File(["png"], "house.png", { type: "image/png" });
		const audio = new File(["mp3"], "memo.mp3", { type: "audio/mpeg" });
		const other = new File(["zip"], "notes.zip", { type: "application/zip" });
		await ingestFiles([image, audio, other], { x: 100, y: 200 }, d);
		expect(d.upload).toHaveBeenCalledTimes(3);
		const items = d.store.getItems();
		expect(items.map((i) => i.type).sort()).toEqual([
			"attachment",
			"audio",
			"image",
		]);
		const imageItem = items.find((i) => i.type === "image");
		expect(imageItem).toMatchObject({
			x: 100,
			y: 200,
			fileId: "id-house.png",
			fileName: "house.png",
			mime: "image/png",
		});
		// Wide images keep their aspect ratio.
		expect(imageItem && imageItem.w / imageItem.h).toBe(2);
		expect(d.onError).not.toHaveBeenCalled();
	});

	it("lays several dropped files out in a grid from the drop point, none on top of another", async () => {
		const d = deps(async (f) => uploaded(f));
		const files = [
			new File(["a"], "a.png", { type: "image/png" }),
			new File(["b"], "b.mp3", { type: "audio/mpeg" }),
			new File(["c"], "c.zip", { type: "application/zip" }),
			new File(["d"], "d.png", { type: "image/png" }),
			new File(["e"], "e.pdf", { type: "application/pdf" }),
		];
		await ingestFiles(files, { x: 100, y: 200 }, d);
		const items = d.store.getItems();
		expect(items).toHaveLength(5);
		const rects = items.map((item) => ({
			name: "fileName" in item ? item.fileName : "",
			x: item.x,
			y: item.y,
			w: item.w,
			h: item.h,
		}));
		// The first file lands where they were dropped.
		expect(rects[0]).toMatchObject({ name: "a.png", x: 100, y: 200 });
		for (const [i, a] of rects.entries())
			for (const b of rects.slice(i + 1)) {
				const apart =
					a.x + a.w <= b.x ||
					b.x + b.w <= a.x ||
					a.y + a.h <= b.y ||
					b.y + b.h <= a.y;
				expect(apart, `${a.name} overlaps ${b.name}`).toBe(true);
			}
		// Five files make a grid of three columns: two rows, the second starting at the drop
		// point's left edge.
		const rows = [...new Set(rects.map((r) => r.y))];
		expect(rows).toHaveLength(2);
		expect(rects.filter((r) => r.x === 100)).toHaveLength(2);
	});

	it("uses the mime type the server detected, not the browser's guess", async () => {
		const d = deps(async (f) => uploaded(f, "audio/wav"));
		await ingestFiles(
			[new File(["x"], "take.bin", { type: "application/octet-stream" })],
			{ x: 0, y: 0 },
			d,
		);
		expect(d.store.getItems()[0]?.type).toBe("audio");
	});

	it("states the limit in MB and leaves nothing on the board for a file over the limit", async () => {
		const d = deps(async () => {
			throw new ApiError(
				413,
				"file_too_large",
				"File too large",
				50 * 1024 * 1024,
			);
		});
		await ingestFiles(
			[new File(["x"], "film.mov", { type: "video/quicktime" })],
			{ x: 0, y: 0 },
			d,
		);
		expect(d.store.getItems()).toEqual([]);
		expect(d.onTooLarge).toHaveBeenCalledWith(expect.stringContaining("50 MB"));
		expect(d.onTooLarge.mock.calls[0]?.[0]).toContain("film.mov");
		expect(d.onError).not.toHaveBeenCalled();
	});

	it("reports other failures and keeps going with the next file", async () => {
		const d = deps(async (f) => {
			if (f.name === "bad.png")
				throw new ApiError(0, "network_error", "Could not reach the server.");
			return uploaded(f);
		});
		await ingestFiles(
			[
				new File(["x"], "bad.png", { type: "image/png" }),
				new File(["y"], "good.png", { type: "image/png" }),
			],
			{ x: 0, y: 0 },
			d,
		);
		expect(d.onError).toHaveBeenCalledWith(expect.stringContaining("bad.png"));
		expect(d.store.getItems()).toHaveLength(1);
	});
});
