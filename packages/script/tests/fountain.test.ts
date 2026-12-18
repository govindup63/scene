import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	type ElementType,
	parseFountain,
	type Script,
	type ScriptElement,
	serializeFountain,
	type TextRun,
} from "../src";

const fixturesDir = join(import.meta.dirname, "fixtures");

function el(type: ElementType, text: string): ScriptElement {
	return { type, content: [{ text }] };
}

function roundTrip(script: Script): Script {
	return parseFountain(serializeFountain(script));
}

describe("parseFountain", () => {
	it("recognises the basic elements", () => {
		const script = parseFountain(
			[
				"INT. KITCHEN - NIGHT",
				"",
				"A kettle whistles.",
				"",
				"SAM",
				"(whispering)",
				"Who's there?",
				"",
				"CUT TO:",
				"",
			].join("\n"),
		);
		expect(script.titlePage).toEqual({});
		expect(script.elements).toEqual([
			el("scene_heading", "INT. KITCHEN - NIGHT"),
			el("action", "A kettle whistles."),
			el("character", "SAM"),
			el("parenthetical", "whispering"),
			el("dialogue", "Who's there?"),
			el("transition", "CUT TO:"),
		]);
	});

	it("reads the title page", () => {
		const script = parseFountain(
			[
				"Title:",
				"    BRICK & STEEL",
				"    FULL RETIRED",
				"Credit: Written by",
				"Author: Stu Maschwitz",
				"Source: Story by KTM",
				"Draft date: 1/20/2012",
				"Contact:",
				"\tNext Level Productions",
				"\t1588 Mission Dr.",
				"",
				"EXT. PATIO - DAY",
			].join("\n"),
		);
		expect(script.titlePage).toEqual({
			title: "BRICK & STEEL\nFULL RETIRED",
			credit: "Written by",
			authors: "Stu Maschwitz",
			source: "Story by KTM",
			draftDate: "1/20/2012",
			contact: "Next Level Productions\n1588 Mission Dr.",
		});
		expect(script.elements).toEqual([el("scene_heading", "EXT. PATIO - DAY")]);
	});

	it("accepts Authors as well as Author", () => {
		expect(parseFountain("Authors: A and B\n\nHi.").titlePage).toEqual({
			authors: "A and B",
		});
	});

	it("honours forcing prefixes", () => {
		const script = parseFountain(
			[
				".OPENING TITLES",
				"",
				"!INT. is action here.",
				"",
				"@McCLANE",
				"Yippee ki-yay.",
				"",
				"> Fade out slowly",
				"",
				"!CUT TO:",
			].join("\n"),
		);
		expect(script.elements).toEqual([
			el("scene_heading", "OPENING TITLES"),
			el("action", "INT. is action here."),
			el("character", "McCLANE"),
			el("dialogue", "Yippee ki-yay."),
			el("transition", "Fade out slowly"),
			el("action", "CUT TO:"),
		]);
	});

	it("does not treat an ellipsis as a forced scene heading", () => {
		expect(parseFountain("...and so it begins.").elements).toEqual([
			el("action", "...and so it begins."),
		]);
	});

	it("reads emphasis", () => {
		const [element] = parseFountain(
			"A *b* **c** ***d*** _e_ \\*f\\* 5 * 3",
		).elements;
		expect(element?.content).toEqual([
			{ text: "A " },
			{ text: "b", italic: true },
			{ text: " " },
			{ text: "c", bold: true },
			{ text: " " },
			{ text: "d", bold: true, italic: true },
			{ text: " " },
			{ text: "e", underline: true },
			{ text: " *f* 5 * 3" },
		]);
	});

	it("reads nested emphasis", () => {
		const [element] = parseFountain("**bold *both* bold**").elements;
		expect(element?.content).toEqual([
			{ text: "bold ", bold: true },
			{ text: "both", bold: true, italic: true },
			{ text: " bold", bold: true },
		]);
	});

	it("imports unsupported constructs as action holding their text", () => {
		const script = parseFountain(
			[
				"# ACT ONE",
				"",
				"= Arjun arrives.",
				"",
				"[[A note]]",
				"",
				"> THE END <",
				"",
				"~La la *la*",
				"",
				"===",
				"",
				"/* Boneyard",
				"",
				"more bones */",
				"",
				"After.",
			].join("\n"),
		);
		expect(script.elements).toEqual([
			el("action", "# ACT ONE"),
			el("action", "= Arjun arrives."),
			el("action", "[[A note]]"),
			el("action", "> THE END <"),
			el("action", "~La la *la*"),
			el("action", "==="),
			el("action", "/* Boneyard"),
			el("action", "more bones */"),
			el("action", "After."),
		]);
	});

	it("imports dual dialogue as two consecutive speeches", () => {
		const script = parseFountain(
			"BRICK\nScrew retirement.\n\nSTEEL ^\nScrew retirement.\n",
		);
		expect(script.elements).toEqual([
			el("character", "BRICK"),
			el("dialogue", "Screw retirement."),
			el("character", "STEEL"),
			el("dialogue", "Screw retirement."),
		]);
	});

	it("handles Windows line endings", () => {
		const script = parseFountain(
			"INT. LAB - DAY\r\n\r\nDR. RAO\r\nIt works!\r\n",
		);
		expect(script.elements).toEqual([
			el("scene_heading", "INT. LAB - DAY"),
			el("character", "DR. RAO"),
			el("dialogue", "It works!"),
		]);
	});

	it("does not read a title page that is not at the top", () => {
		const script = parseFountain("Hello.\n\nTitle: nope");
		expect(script.titlePage).toEqual({});
		expect(script.elements).toEqual([
			el("action", "Hello."),
			el("action", "Title: nope"),
		]);
	});

	it("keeps unknown title page keys as action", () => {
		const script = parseFountain("Title: X\nCopyright: 2026\n\nHi.");
		expect(script.titlePage).toEqual({ title: "X" });
		expect(script.elements).toEqual([
			el("action", "Copyright: 2026"),
			el("action", "Hi."),
		]);
	});
});

describe("serializeFountain", () => {
	it("writes plain Fountain when no forcing is needed", () => {
		const text = serializeFountain({
			titlePage: { title: "T", authors: "A" },
			elements: [
				el("scene_heading", "INT. KITCHEN - NIGHT"),
				el("action", "A kettle whistles."),
				el("character", "SAM"),
				el("parenthetical", "whispering"),
				el("dialogue", "Who's there?"),
				el("transition", "CUT TO:"),
			],
		});
		expect(text).toBe(
			[
				"Title: T",
				"Author: A",
				"",
				"INT. KITCHEN - NIGHT",
				"",
				"A kettle whistles.",
				"",
				"SAM",
				"(whispering)",
				"Who's there?",
				"",
				"CUT TO:",
				"",
			].join("\n"),
		);
	});

	it("forces elements that would be detected as something else", () => {
		const text = serializeFountain({
			titlePage: {},
			elements: [
				el("scene_heading", "THE MOON"),
				el("action", "INT. is short for interior."),
				el("character", "McCLANE"),
				el("dialogue", "Hi."),
				el("transition", "Fade out."),
				el("action", "SMASH CUT TO:"),
				el("character", "ALONE"),
			],
		});
		expect(text).toBe(
			[
				".THE MOON",
				"",
				"!INT. is short for interior.",
				"",
				"@McCLANE",
				"Hi.",
				"",
				">Fade out.",
				"",
				"!SMASH CUT TO:",
				"",
				"@ALONE",
				"",
			].join("\n"),
		);
	});

	it("writes emphasis and escapes literal marks", () => {
		const text = serializeFountain({
			titlePage: {},
			elements: [
				{
					type: "action",
					content: [
						{ text: "a " },
						{ text: "b", bold: true },
						{ text: "c", bold: true, italic: true },
						{ text: "d", italic: true },
						{ text: " 5 * 3 and snake_case" },
					],
				},
			],
		});
		expect(text).toBe("a **b*c**d* 5 \\* 3 and snake\\_case\n");
	});

	it("does not write an action that opens a boneyard over the blocks after it", () => {
		const script: Script = {
			titlePage: {},
			elements: [
				el("action", "/* open"),
				el("character", "SAM"),
				el("dialogue", "Hi."),
			],
		};
		expect(roundTrip(script)).toEqual(script);
	});

	it("writes dialogue with no cue using an empty forced cue", () => {
		const script: Script = {
			titlePage: {},
			elements: [el("action", "Hi."), el("dialogue", "Who said that?")],
		};
		expect(serializeFountain(script)).toBe("Hi.\n\n@\nWho said that?\n");
		expect(roundTrip(script)).toEqual(script);
	});
});

const WORDS = [
	"INT.",
	"EXT.",
	"int.",
	"EST.",
	"I/E.",
	"CUT",
	"TO:",
	"(beat)",
	"(",
	")",
	"@",
	"!",
	".",
	"..",
	">",
	"<",
	"^",
	"~",
	"#",
	"=",
	"===",
	"[[note]]",
	"/*",
	"*/",
	"*",
	"**",
	"_",
	"__",
	"\\",
	"Title:",
	"Contact:",
	"ARJUN",
	"arjun",
	"Hello",
	"world.",
	"V.O.",
	"(V.O.)",
	"CONT'D",
	"चाय",
	"Ça",
	"ß",
	"42",
	"-",
];

function makeRandom(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const TYPES: ElementType[] = [
	"scene_heading",
	"action",
	"character",
	"dialogue",
	"parenthetical",
	"transition",
	"shot",
];

function randomRuns(random: () => number): TextRun[] {
	const pick = <T>(items: T[]): T =>
		items[Math.floor(random() * items.length)] as T;
	const count = 1 + Math.floor(random() * 5);
	const runs: TextRun[] = [];
	for (let i = 0; i < count; i++) {
		let text = pick(WORDS);
		if (i > 0) text = ` ${text}`;
		const run: TextRun = { text };
		if (random() < 0.25) run.bold = true;
		if (random() < 0.25) run.italic = true;
		if (random() < 0.2) run.underline = true;
		const last = runs[runs.length - 1];
		if (
			last &&
			last.bold === run.bold &&
			last.italic === run.italic &&
			last.underline === run.underline
		) {
			last.text += run.text;
		} else {
			runs.push(run);
		}
	}
	return runs;
}

function randomScript(seed: number): Script {
	const random = makeRandom(seed);
	const elements: ScriptElement[] = [];
	const count = 1 + Math.floor(random() * 12);
	for (let i = 0; i < count; i++) {
		const type = TYPES[Math.floor(random() * TYPES.length)] as ElementType;
		elements.push({ type, content: randomRuns(random) });
	}
	const titlePage: Script["titlePage"] = {};
	if (random() < 0.3) titlePage.title = "A Title";
	if (random() < 0.2) titlePage.contact = "line one\nline two";
	return { titlePage, elements };
}

describe("round trip law", () => {
	it("holds for generated scripts", () => {
		for (let seed = 1; seed <= 3000; seed++) {
			const script = randomScript(seed);
			const text = serializeFountain(script);
			expect(parseFountain(text), `seed ${seed}\n${text}`).toEqual(script);
		}
	});

	it("writes shots with a trailing [[shot]] note, which other tools hide", () => {
		const script: Script = {
			titlePage: {},
			elements: [
				el("shot", "ANGLE ON the door"),
				el("shot", "!close on her hand"),
			],
		};
		expect(serializeFountain(script)).toBe(
			"ANGLE ON the door [[shot]]\n\n\\!close on her hand [[shot]]\n",
		);
		expect(roundTrip(script)).toEqual(script);
	});
});

describe("fixtures", () => {
	const files = readdirSync(fixturesDir).filter((f) => f.endsWith(".fountain"));

	it("has at least 20 fixture scripts including sample.fountain", () => {
		expect(files.length).toBeGreaterThanOrEqual(20);
		expect(files).toContain("sample.fountain");
	});

	for (const file of files) {
		it(`round-trips ${file}`, () => {
			const script = parseFountain(
				readFileSync(join(fixturesDir, file), "utf8"),
			);
			expect(script.elements.length).toBeGreaterThan(0);
			expect(roundTrip(script)).toEqual(script);
		});
	}

	it("writes sample.fountain back byte for byte", () => {
		const text = readFileSync(join(fixturesDir, "sample.fountain"), "utf8");
		const script = parseFountain(text);
		expect(script.titlePage.title).toBe("The Last Train to Pune");
		expect(
			script.elements.filter((e) => e.type === "scene_heading").length,
		).toBeGreaterThanOrEqual(3);
		expect(serializeFountain(script)).toBe(text);
	});
});
