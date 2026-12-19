import { layout, pageCount, type ScriptElement } from "@scene/script";
import { describe, expect, it } from "vitest";
import { parseSceneHeading } from "../src/features/page/heading";
import {
	formatEighths,
	planPages,
	sceneEighths,
} from "../src/features/page/pagination";
import { el } from "./page-helpers";

const words = (count: number) => Array(count).fill("abcd").join(" ");
// Twelve four-letter words fill one 60-column action line.
const actionLines = (lines: number) => el("action", words(lines * 12));
const shortActions = (count: number) =>
	Array.from({ length: count }, (_, i) => el("action", `Line ${i}.`));

describe("planPages", () => {
	it("breaks a three-page script before the first element of pages 2 and 3", () => {
		const script = shortActions(70);
		const plan = planPages(script, "film");
		const pages = layout({ titlePage: {}, elements: script }, "film");
		expect(plan.pages).toBe(3);
		expect(plan.pages).toBe(pageCount(script, "film"));
		// Page 1 holds 28 one-line actions with a blank line between each (55 lines).
		expect(plan.breaks.map((b) => [b.elementIndex, b.page])).toEqual([
			[28, 2],
			[56, 3],
		]);
		expect(pages[1]?.[0]?.text).toBe("Line 28.");
		expect(plan.breaks[0]?.fill).toBe(0);
	});

	it("reports one page and no breaks for a short script", () => {
		const plan = planPages(shortActions(3), "film");
		expect(plan.pages).toBe(1);
		expect(plan.breaks).toEqual([]);
		// Three lines and two blanks used out of 55.
		expect(plan.lastFill).toBe(50);
	});

	it("moves a block that mostly falls on the next page to that page", () => {
		// 24 short actions use 47 lines; the long block gets 7 lines on page 1 and 13 on page 2.
		const script = [...shortActions(24), actionLines(20), el("action", "End.")];
		const plan = planPages(script, "film");
		expect(plan.breaks[0]?.elementIndex).toBe(24);
		expect(plan.breaks[0]?.page).toBe(2);
		expect(plan.breaks[0]?.fill).toBe(55 - 47);
	});

	it("keeps a block that mostly fits on its page there and breaks after it", () => {
		// 10 short actions use 19 lines; the block gets 35 lines on page 1 and 5 on page 2.
		const script = [...shortActions(10), actionLines(40), el("action", "End.")];
		const plan = planPages(script, "film");
		expect(plan.breaks[0]?.elementIndex).toBe(11);
		expect(plan.breaks[0]?.fill).toBe(0);
	});

	it("follows speeches that layout splits with (MORE) and (CONT'D)", () => {
		const script: ScriptElement[] = [
			...shortActions(25),
			el("character", "Meera"),
			el("dialogue", words(12 * 3)),
			el("parenthetical", "beat"),
			el("dialogue", words(12 * 5)),
			el("action", "After."),
		];
		const plan = planPages(script, "film");
		expect(plan.pages).toBe(pageCount(script, "film"));
		expect(plan.breaks).toHaveLength(plan.pages - 1);
		for (const [i, start] of plan.starts.entries()) {
			expect(start, `element ${i}`).toBeDefined();
		}
		const last = plan.starts.at(-1);
		expect(last?.page).toBe(plan.pages - 1);
	});

	it("handles an empty script and empty lines", () => {
		expect(planPages([], "film").pages).toBe(0);
		const plan = planPages([el("action", "")], "film");
		expect(plan.pages).toBe(1);
		expect(plan.starts).toEqual([{ page: 0, line: 0 }]);
	});

	it("places every break in a feature-length script", () => {
		const script: ScriptElement[] = [];
		for (let i = 0; i < 215; i++) {
			script.push(el("scene_heading", `INT. CARRIAGE ${i} - NIGHT`));
			script.push(el("action", words(30)));
			for (const name of ["ARJUN", "MEERA", "ARJUN", "MEERA"]) {
				script.push(el("character", name), el("dialogue", words(25)));
			}
		}
		const plan = planPages(script, "film");
		expect(plan.pages).toBeGreaterThanOrEqual(120);
		expect(plan.breaks.length).toBe(plan.pages - 1);
	});
});

describe("sceneEighths", () => {
	it("measures a scene from its heading to the next in eighths of a page", () => {
		const script = [
			el("scene_heading", "INT. KITCHEN - NIGHT"),
			...shortActions(13),
			el("scene_heading", "EXT. ROOF - DAY"),
			el("action", "Wind."),
		];
		const plan = planPages(script, "film");
		// 27 lines plus the blank before the next heading: 28 of 55 is about 4/8.
		expect(sceneEighths(plan, 0, 14)).toBe(4);
		// Never less than an eighth.
		expect(sceneEighths(plan, 14, null)).toBe(1);
	});
});

describe("formatEighths", () => {
	it.each([
		[1, "1/8"],
		[3, "3/8"],
		[4, "4/8"],
		[8, "1"],
		[10, "1 2/8"],
		[16, "2"],
		[23, "2 7/8"],
	])("writes %i eighths as %s", (eighths, text) => {
		expect(formatEighths(eighths)).toBe(text);
	});
});

describe("parseSceneHeading", () => {
	it.each([
		[
			"INT. KITCHEN - NIGHT",
			{ tag: "INT", location: "KITCHEN", time: "NIGHT" },
		],
		["ext. road 2 - day", { tag: "EXT", location: "ROAD 2", time: "DAY" }],
		[
			"INT./EXT. CAR - MOVING - DAY",
			{ tag: "INT/EXT", location: "CAR - MOVING", time: "DAY" },
		],
		["I/E CAR - DAY", { tag: "INT/EXT", location: "CAR", time: "DAY" }],
		["EXT ROOF", { tag: "EXT", location: "ROOF", time: "" }],
		[
			"INT. HALL – CONTINUOUS",
			{ tag: "INT", location: "HALL", time: "CONTINUOUS" },
		],
	])("reads %s", (heading, parts) => {
		expect(parseSceneHeading(heading)).toEqual(parts);
	});

	it.each(["", "INTERIOR HALL", "EST. CITY", "INT.", "A DREAM"])(
		"leaves %j whole",
		(heading) => {
			expect(parseSceneHeading(heading)).toBeNull();
		},
	);
});
