import { describe, expect, it } from "vitest";
import {
	ignoresShortcuts,
	TOOLS,
	toolForKey,
} from "../src/features/desk/tools";
import {
	FIT_PADDING,
	gridOpacity,
	zoomAbout,
	zoomPercent,
} from "../src/features/desk/zoom";

describe("board tools", () => {
	it("has a single-letter shortcut for each tool, in toolbar order", () => {
		expect(TOOLS.map((tool) => [tool.label, tool.key])).toEqual([
			["Select", "v"],
			["Text", "t"],
			["Draw", "d"],
			["Arrow", "a"],
			["Character", "c"],
			["Upload", "u"],
		]);
	});

	it("finds a tool from its letter, either case", () => {
		expect(toolForKey("d")?.id).toBe("draw");
		expect(toolForKey("A")?.id).toBe("arrow");
		expect(toolForKey("x")).toBeUndefined();
	});

	it("leaves keys alone while typing in a note, a field, or a dialog", () => {
		const textarea = document.createElement("textarea");
		const input = document.createElement("input");
		const dialog = document.createElement("div");
		dialog.setAttribute("role", "dialog");
		const inDialog = document.createElement("button");
		dialog.append(inDialog);
		document.body.append(textarea, input, dialog);
		for (const target of [textarea, input, inDialog])
			expect(ignoresShortcuts(target)).toBe(true);
		expect(ignoresShortcuts(document.body)).toBe(false);
		expect(ignoresShortcuts(null)).toBe(false);
	});
});

describe("board zoom", () => {
	it("shows the zoom as a whole percentage", () => {
		expect(zoomPercent(1)).toBe("100%");
		expect(zoomPercent(0.456)).toBe("46%");
		expect(zoomPercent(2.5)).toBe("250%");
	});

	it("fades the dot grid out as the board zooms far out", () => {
		expect(gridOpacity(1)).toBe(1);
		expect(gridOpacity(0.6)).toBe(1);
		expect(gridOpacity(0.2)).toBe(0);
		expect(gridOpacity(0.1)).toBe(0);
		const half = gridOpacity(0.4);
		expect(half).toBeGreaterThan(0);
		expect(half).toBeLessThan(1);
	});

	it("resets the zoom about the middle of the view, so what is there stays there", () => {
		const next = zoomAbout({ x: 100, y: 50, zoom: 0.5 }, 800, 600, 1);
		// The board point in the middle of the view before: ((400 - 100) / 0.5, (300 - 50) / 0.5).
		expect(next).toEqual({ x: 400 - 600, y: 300 - 500, zoom: 1 });
	});
});

describe("fitting the board in view", () => {
	const percent = (value: string) => Number(value.replace("%", ""));

	it("leaves a small margin, so a board opens as large as it can", () => {
		expect(percent(FIT_PADDING.top)).toBeLessThanOrEqual(6);
		expect(percent(FIT_PADDING.left)).toBeLessThanOrEqual(6);
		expect(percent(FIT_PADDING.right)).toBeLessThanOrEqual(6);
	});

	it("leaves more room at the bottom, where the tools float", () => {
		expect(percent(FIT_PADDING.bottom)).toBeGreaterThan(
			percent(FIT_PADDING.top),
		);
	});
});
