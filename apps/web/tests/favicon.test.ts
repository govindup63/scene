import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const webRoot = resolve(import.meta.dirname, "..");

describe("favicon", () => {
	it("is linked from index.html and the file exists", () => {
		const html = readFileSync(resolve(webRoot, "index.html"), "utf8");
		const link = html.match(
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
});
