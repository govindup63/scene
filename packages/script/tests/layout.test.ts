import { describe, expect, it } from "vitest";
import {
	type ElementType,
	FORMATS,
	type FormatId,
	type LaidOutLine,
	layout,
	pageCount,
	type Script,
	type ScriptElement,
} from "../src";

const ALL_TYPES: ElementType[] = [
	"scene_heading",
	"action",
	"character",
	"dialogue",
	"parenthetical",
	"transition",
	"shot",
];
const FORMAT_IDS: FormatId[] = ["film", "tv", "stage", "audio"];

function el(type: ElementType, text: string): ScriptElement {
	return { type, content: [{ text }] };
}

function script(elements: ScriptElement[]): Script {
	return { titlePage: {}, elements };
}

function texts(page: LaidOutLine[] | undefined): string[] {
	return (page ?? []).map((line) => line.text);
}

// One-line actions take two lines each (the line and a blank before it), except at the top of a page.
function filler(count: number): ScriptElement[] {
	return Array.from({ length: count }, (_, i) =>
		el("action", `Line ${i + 1}.`),
	);
}

describe("FORMATS", () => {
	it("has the four formats with every element type laid out", () => {
		expect(Object.keys(FORMATS).sort()).toEqual([...FORMAT_IDS].sort());
		for (const id of FORMAT_IDS) {
			const profile = FORMATS[id];
			expect(profile.id).toBe(id);
			expect(profile.label.length).toBeGreaterThan(0);
			expect(profile.linesPerPage).toBeGreaterThan(40);
			for (const type of ALL_TYPES) {
				const element = profile.elements[type];
				expect(element.indent + element.width).toBeLessThanOrEqual(60);
				expect(element.width).toBeGreaterThan(0);
			}
		}
	});

	it("uses standard film margins", () => {
		const film = FORMATS.film;
		expect(film.linesPerPage).toBe(55);
		expect(film.elements.action).toMatchObject({
			indent: 0,
			width: 60,
			uppercase: false,
		});
		expect(film.elements.scene_heading).toMatchObject({
			indent: 0,
			width: 60,
			uppercase: true,
		});
		expect(film.elements.character).toMatchObject({
			indent: 22,
			uppercase: true,
		});
		expect(film.elements.dialogue).toMatchObject({ indent: 10, width: 35 });
		expect(film.elements.parenthetical).toMatchObject({ indent: 16 });
		expect(film.elements.transition).toMatchObject({
			align: "right",
			uppercase: true,
		});
		expect(film.available).toEqual(ALL_TYPES);
	});

	it("offers shots only in film and television", () => {
		expect(FORMATS.tv.available).toContain("shot");
		expect(FORMATS.stage.available).not.toContain("shot");
		expect(FORMATS.audio.available).not.toContain("shot");
	});

	it("centres character names in stage plays", () => {
		expect(FORMATS.stage.elements.character.align).toBe("center");
	});
});

describe("layout", () => {
	it("wraps lines to the element width and indents them", () => {
		const long = "word ".repeat(30).trim();
		const [page] = layout(
			script([el("action", long), el("dialogue", long)]),
			"film",
		);
		expect(page).toBeDefined();
		const lines = page ?? [];
		const action = lines.slice(0, 3);
		expect(
			action.every((line) => line.text.length <= 60 && line.indent === 0),
		).toBe(true);
		expect(action.map((line) => line.text).join(" ")).toBe(long);
		const dialogue = lines.slice(3);
		expect(
			dialogue.every((line) => line.text.length <= 35 && line.indent === 10),
		).toBe(true);
		expect(dialogue.map((line) => line.text).join(" ")).toBe(long);
	});

	it("breaks words longer than the width", () => {
		const [page] = layout(script([el("dialogue", "x".repeat(80))]), "film");
		expect(texts(page)).toEqual([
			"x".repeat(35),
			"x".repeat(35),
			"x".repeat(10),
		]);
	});

	it("uppercases, adds parentheses, and aligns", () => {
		const [page] = layout(
			script([
				el("scene_heading", "int. kitchen - night"),
				el("character", "sam"),
				el("parenthetical", "whispering"),
				el("dialogue", "Hi."),
				el("transition", "cut to:"),
			]),
			"film",
		);
		expect(page).toEqual([
			{ text: "INT. KITCHEN - NIGHT", indent: 0 },
			{ text: "", indent: 0 },
			{ text: "SAM", indent: 22 },
			{ text: "(whispering)", indent: 16 },
			{ text: "Hi.", indent: 10 },
			{ text: "", indent: 0 },
			{ text: "CUT TO:", indent: 53 },
		]);
	});

	it("marks lines that are entirely bold or underlined", () => {
		const [page] = layout(
			script([
				{
					type: "action",
					content: [{ text: "Loud.", bold: true, underline: true }],
				},
				{
					type: "action",
					content: [{ text: "Half " }, { text: "loud.", bold: true }],
				},
			]),
			"film",
		);
		expect(page?.[0]).toEqual({
			text: "Loud.",
			indent: 0,
			bold: true,
			underline: true,
		});
		expect(page?.[2]).toEqual({ text: "Half loud.", indent: 0 });
	});

	it("never puts more than linesPerPage lines on a page or starts a page with a blank", () => {
		for (const id of FORMAT_IDS) {
			const pages = layout(script(filler(100)), id);
			expect(pages.length).toBeGreaterThan(1);
			for (const page of pages) {
				expect(page.length).toBeLessThanOrEqual(FORMATS[id].linesPerPage);
				expect(page[0]?.text).not.toBe("");
			}
		}
	});

	it("fills a film page with 55 lines", () => {
		const pages = layout(script(filler(29)), "film");
		expect(pages[0]?.length).toBe(55);
		expect(texts(pages[1])).toEqual(["Line 29."]);
	});

	it("keeps a character cue with its first line of dialogue", () => {
		// 27 actions use 53 lines. A cue would need a blank, the cue, and a dialogue line: 56.
		const pages = layout(
			script([...filler(27), el("character", "SAM"), el("dialogue", "Hi.")]),
			"film",
		);
		expect(pages.length).toBe(2);
		expect(texts(pages[0]).at(-1)).toBe("Line 27.");
		expect(texts(pages[1])).toEqual(["SAM", "Hi."]);
	});

	it("moves a scene heading that would end a page to the next page", () => {
		const pages = layout(
			script([
				...filler(27),
				el("scene_heading", "INT. HALL - DAY"),
				el("action", "Quiet."),
			]),
			"film",
		);
		expect(texts(pages[1])).toEqual(["INT. HALL - DAY", "", "Quiet."]);
	});

	it("splits long dialogue across pages with MORE and CONT'D", () => {
		const speech = Array.from(
			{ length: 20 },
			(_, i) => `Sentence number ${i + 1} goes here.`,
		).join(" ");
		const pages = layout(
			script([
				...filler(20),
				el("character", "sam (V.O.)"),
				el("dialogue", speech),
				el("action", "After."),
			]),
			"film",
		);
		expect(pages.length).toBe(2);
		const first = pages[0] ?? [];
		const second = pages[1] ?? [];
		expect(first.length).toBeLessThanOrEqual(55);
		expect(first.at(-1)).toEqual({ text: "(MORE)", indent: 22 });
		expect(first.at(-2)?.indent).toBe(10);
		expect(second[0]).toEqual({ text: "SAM (V.O.) (CONT'D)", indent: 22 });
		expect(second[1]?.indent).toBe(10);
		const dialogue = [...first, ...second]
			.filter((line) => line.indent === 10)
			.map((line) => line.text)
			.join(" ");
		expect(dialogue).toBe(speech);
	});

	it("does not end a page on a parenthetical", () => {
		// 26 actions use 51 lines, leaving 4: blank, cue, dialogue, then the parenthetical would be last.
		const pages = layout(
			script([
				...filler(26),
				el("character", "SAM"),
				el("dialogue", "One."),
				el("parenthetical", "beat"),
				el("dialogue", "Two."),
			]),
			"film",
		);
		expect(texts(pages[0]).slice(-3)).toEqual(["SAM", "One.", "(MORE)"]);
		expect(texts(pages[1])).toEqual(["SAM (CONT'D)", "(beat)", "Two."]);
	});

	it("does not add a second CONT'D to a cue that already has one", () => {
		const speech = "Words and more words. ".repeat(40).trim();
		const pages = layout(
			script([
				...filler(20),
				el("character", "SAM (CONT'D)"),
				el("dialogue", speech),
			]),
			"film",
		);
		expect(pages[1]?.[0]?.text).toBe("SAM (CONT'D)");
	});
});

describe("pageCount", () => {
	it("counts the pages layout produces", () => {
		expect(pageCount([], "film")).toBe(0);
		expect(pageCount(filler(1), "film")).toBe(1);
		expect(pageCount(filler(29), "film")).toBe(2);
		expect(pageCount(filler(29), "film")).toBe(
			layout(script(filler(29)), "film").length,
		);
	});

	it("counts an empty element as a page so a new script shows one page", () => {
		expect(pageCount([{ type: "action", content: [] }], "film")).toBe(1);
	});
});
