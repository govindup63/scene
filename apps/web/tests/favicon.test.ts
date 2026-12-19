import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const webRoot = resolve(import.meta.dirname, "..");

function indexHtml(): string {
	return readFileSync(resolve(webRoot, "index.html"), "utf8");
}

// Width and height from a PNG's IHDR chunk.
function pngSize(path: string): [number, number] {
	const bytes = readFileSync(path);
	expect(bytes.subarray(1, 4).toString("ascii")).toBe("PNG");
	return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

describe("favicon", () => {
	it("is linked from index.html and the file exists", () => {
		const link = indexHtml().match(
			/<link rel="icon" type="image\/svg\+xml" href="([^"]+)"/,
		);

		expect(link?.[1]).toBe("/favicon.svg");
		expect(existsSync(resolve(webRoot, "public", "favicon.svg"))).toBe(true);
	});

	it("is an ink page mark with one highlighter line, from the design's colours", () => {
		const svg = readFileSync(resolve(webRoot, "public", "favicon.svg"), "utf8");
		expect(svg).toMatch(/<title>Scene<\/title>/);
		expect(svg).toContain('fill="#17171a"');
		expect(svg.match(/#ffe566/g)).toHaveLength(1);
		expect(svg).not.toMatch(/#8c3b2b|#fffdf8/);
	});

	it.each([
		[/<link rel="icon" type="image\/png" sizes="32x32" href="([^"]+)"/, 32],
		[/<link rel="apple-touch-icon" href="([^"]+)"/, 180],
	])("links a PNG fallback that exists at its size", (pattern, size) => {
		const href = indexHtml().match(pattern)?.[1];
		expect(href).toBeDefined();
		expect(pngSize(resolve(webRoot, "public", `.${href}`))).toEqual([
			size,
			size,
		]);
	});

	it("links a web app manifest whose icons exist at the sizes it names", () => {
		const href = indexHtml().match(/<link rel="manifest" href="([^"]+)"/)?.[1];
		expect(href).toBe("/manifest.webmanifest");
		const manifest = JSON.parse(
			readFileSync(resolve(webRoot, "public", "manifest.webmanifest"), "utf8"),
		) as {
			name: string;
			icons: { src: string; sizes: string; type: string }[];
		};
		expect(manifest.name).toBe("Scene");
		expect(manifest.icons.map((icon) => icon.sizes).sort()).toEqual([
			"192x192",
			"512x512",
		]);
		for (const icon of manifest.icons) {
			const size = Number(icon.sizes.split("x")[0]);
			expect(icon.type).toBe("image/png");
			expect(pngSize(resolve(webRoot, "public", `.${icon.src}`))).toEqual([
				size,
				size,
			]);
		}
	});
});
