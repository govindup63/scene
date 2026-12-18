import { describe, expect, it } from "vitest";
import {
	STROKE_SIZE,
	strokePath,
	strokeToItem,
} from "../src/features/desk/drawing";

describe("drawing strokes", () => {
	it("stores points relative to the item origin, padded by the stroke size", () => {
		const item = strokeToItem(
			[
				[100, 200, 0.5],
				[150, 260, 0.6],
				[120, 220, 0.4],
			],
			"#8c3b2b",
		);
		expect(item).toEqual({
			type: "drawing",
			x: 100 - STROKE_SIZE,
			y: 200 - STROKE_SIZE,
			w: 50 + STROKE_SIZE * 2,
			h: 60 + STROKE_SIZE * 2,
			color: "#8c3b2b",
			points: [
				[STROKE_SIZE, STROKE_SIZE, 0.5],
				[50 + STROKE_SIZE, 60 + STROKE_SIZE, 0.6],
				[20 + STROKE_SIZE, 20 + STROKE_SIZE, 0.4],
			],
		});
	});

	it("keeps a single dot as a small item", () => {
		const item = strokeToItem([[10, 10, 0.5]], "#000000");
		expect(item?.w).toBe(STROKE_SIZE * 2);
		expect(item?.h).toBe(STROKE_SIZE * 2);
	});

	it("returns nothing for an empty stroke", () => {
		expect(strokeToItem([], "#000000")).toBeNull();
	});

	it("renders an SVG path for a stroke", () => {
		const d = strokePath([
			[0, 0, 0.5],
			[10, 10, 0.5],
			[20, 5, 0.5],
		]);
		expect(d.startsWith("M")).toBe(true);
		expect(d.endsWith("Z")).toBe(true);
	});
});
