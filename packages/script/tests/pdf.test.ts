import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
	decodePDFRawStream,
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFName,
	type PDFPage,
	PDFRawStream,
} from "pdf-lib";
import { describe, expect, it } from "vitest";
import {
	type ElementType,
	layout,
	linesPdfCannotDraw,
	parseFountain,
	renderPdf,
	type Script,
	type ScriptElement,
} from "../src";

interface DrawnText {
	text: string;
	x: number;
	y: number;
	font: string;
	size: number;
}

function el(type: ElementType, text: string): ScriptElement {
	return { type, content: [{ text }] };
}

function streamText(stream: PDFRawStream): string {
	return new TextDecoder("latin1").decode(decodePDFRawStream(stream).decode());
}

function pageContent(page: PDFPage): string {
	const contents = page.node.Contents();
	const streams =
		contents instanceof PDFArray
			? contents.asArray().map((ref) => page.doc.context.lookup(ref))
			: [contents];
	return streams
		.filter((stream): stream is PDFRawStream => stream instanceof PDFRawStream)
		.map(streamText)
		.join("\n");
}

function hexToText(hex: string): string {
	let text = "";
	for (let i = 0; i < hex.length; i += 2) {
		text += String.fromCharCode(Number.parseInt(hex.slice(i, i + 2), 16));
	}
	return text;
}

function fontNames(page: PDFPage): Map<string, string> {
	const names = new Map<string, string>();
	const fonts = page.node.Resources()?.lookup(PDFName.of("Font"), PDFDict);
	for (const [name, ref] of fonts?.entries() ?? []) {
		const base = page.doc.context
			.lookup(ref, PDFDict)
			.lookup(PDFName.of("BaseFont"), PDFName);
		names.set(name.decodeText(), base.decodeText());
	}
	return names;
}

function drawnTexts(page: PDFPage): DrawnText[] {
	const pattern =
		/\/(\S+) (\d+(?:\.\d+)?) Tf[\s\S]*?1 0 0 1 (-?[\d.]+) (-?[\d.]+) Tm\s*<([0-9A-Fa-f]*)> Tj/g;
	const names = fontNames(page);
	return [...pageContent(page).matchAll(pattern)].map((match) => ({
		font: names.get(match[1] ?? "") ?? "",
		size: Number(match[2]),
		x: Number(match[3]),
		y: Number(match[4]),
		text: hexToText(match[5] ?? ""),
	}));
}

function longScript(withTitle: boolean): Script {
	const elements: ScriptElement[] = [el("scene_heading", "INT. HALL - DAY")];
	for (let i = 0; i < 40; i++)
		elements.push(el("action", `Something happens, number ${i + 1}.`));
	elements.push(el("character", "SAM"));
	elements.push(
		el("dialogue", "This speech goes on and on. ".repeat(40).trim()),
	);
	for (let i = 0; i < 40; i++)
		elements.push(el("action", `More happens, number ${i + 1}.`));
	return {
		titlePage: withTitle ? { title: "Long Night", authors: "A. Writer" } : {},
		elements,
	};
}

describe("renderPdf", () => {
	it("returns a PDF with US Letter pages", async () => {
		const bytes = await renderPdf(longScript(true), "film");
		expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
		const doc = await PDFDocument.load(bytes);
		for (const page of doc.getPages()) {
			expect(page.getSize()).toEqual({ width: 612, height: 792 });
		}
	});

	it("draws all text in 12 point Courier", async () => {
		const doc = await PDFDocument.load(
			await renderPdf(longScript(true), "film"),
		);
		const drawn = doc.getPages().flatMap(drawnTexts);
		expect(drawn.length).toBeGreaterThan(50);
		for (const item of drawn) {
			expect(item.size).toBe(12);
			expect(item.font.startsWith("Courier")).toBe(true);
		}
	});

	it("puts a title page first when a title page field is set", async () => {
		const script = longScript(true);
		const doc = await PDFDocument.load(await renderPdf(script, "film"));
		expect(doc.getPageCount()).toBe(layout(script, "film").length + 1);
		const title = drawnTexts(doc.getPage(0)).map((item) => item.text);
		expect(title).toContain("LONG NIGHT");
		expect(title).toContain("A. Writer");
		expect(title.some((text) => /^\d+\.$/.test(text))).toBe(false);
		const firstBody = drawnTexts(doc.getPage(1)).map((item) => item.text);
		expect(firstBody[0]).toBe("INT. HALL - DAY");
	});

	it("leaves out the title page when no field is set", async () => {
		const script = longScript(false);
		const doc = await PDFDocument.load(await renderPdf(script, "film"));
		expect(doc.getPageCount()).toBe(layout(script, "film").length);
		expect(drawnTexts(doc.getPage(0))[0]?.text).toBe("INT. HALL - DAY");
	});

	it("numbers pages at the top right from page 2", async () => {
		const doc = await PDFDocument.load(
			await renderPdf(longScript(false), "film"),
		);
		const pages = doc.getPages();
		expect(pages.length).toBeGreaterThanOrEqual(3);
		expect(
			drawnTexts(pages[0] as PDFPage).some((item) => /^\d+\.$/.test(item.text)),
		).toBe(false);
		pages.slice(1).forEach((page, i) => {
			const number = drawnTexts(page).find((item) => item.text === `${i + 2}.`);
			expect(number).toBeDefined();
			expect(number?.y).toBeGreaterThan(720);
			// Right edge of the number sits at 7.5 inches: x + chars * 7.2 = 540.
			expect((number?.x ?? 0) + (number?.text.length ?? 0) * 7.2).toBeCloseTo(
				540,
				1,
			);
		});
	});

	it("lays out lines at one inch from the top and 1.5 inches from the left", async () => {
		const doc = await PDFDocument.load(
			await renderPdf(longScript(false), "film"),
		);
		const heading = drawnTexts(doc.getPage(0))[0];
		expect(heading?.x).toBeCloseTo(108, 1);
		expect(heading?.y).toBeCloseTo(792 - 72 - 12 + 3, 0);
	});

	it("marks dialogue split across pages with MORE and CONT'D", async () => {
		const doc = await PDFDocument.load(
			await renderPdf(longScript(false), "film"),
		);
		const texts = doc
			.getPages()
			.flatMap(drawnTexts)
			.map((item) => item.text);
		expect(texts).toContain("(MORE)");
		expect(texts).toContain("SAM (CONT'D)");
	});

	it("uses bold and italic Courier for marked text", async () => {
		const script: Script = {
			titlePage: {},
			elements: [
				{
					type: "action",
					content: [
						{ text: "plain " },
						{ text: "bold", bold: true },
						{ text: " slanted", italic: true },
					],
				},
			],
		};
		const doc = await PDFDocument.load(await renderPdf(script, "film"));
		const drawn = drawnTexts(doc.getPage(0));
		expect(drawn.map((item) => [item.text, item.font])).toEqual([
			["plain ", "Courier"],
			["bold", "Courier-Bold"],
			[" slanted", "Courier-Oblique"],
		]);
		expect(drawn[1]?.x).toBeCloseTo(108 + 6 * 7.2, 1);
	});

	it("replaces characters Courier cannot draw instead of failing", async () => {
		const script: Script = {
			titlePage: {},
			elements: [el("action", "चाय costs ₹10 – café")],
		};
		const doc = await PDFDocument.load(await renderPdf(script, "film"));
		expect(drawnTexts(doc.getPage(0))[0]?.text).toBe(
			"??? costs ?10 \x96 caf\xe9",
		);
	});

	it("renders the sample script in every format", async () => {
		const script = parseFountain(
			readFileSync(
				join(import.meta.dirname, "fixtures", "sample.fountain"),
				"utf8",
			),
		);
		for (const format of ["film", "tv", "stage", "audio"] as const) {
			const doc = await PDFDocument.load(await renderPdf(script, format));
			expect(doc.getPageCount()).toBe(layout(script, format).length + 1);
		}
	});
});

describe("linesPdfCannotDraw", () => {
	it("finds the lines with characters Courier cannot draw, and which characters", async () => {
		expect(
			await linesPdfCannotDraw([
				"INT. HALL - DAY",
				"Café, naïve, “quoted” – fine.",
				"राम दरवाज़ा खोलता है।",
				"",
				"Mei says 你好 twice: 你好.",
			]),
		).toEqual([
			{
				text: "राम दरवाज़ा खोलता है।",
				characters: [
					"र",
					"ा",
					"म",
					"द",
					"व",
					"ज",
					"़",
					"ख",
					"ो",
					"ल",
					"त",
					"ह",
					"ै",
					"।",
				],
			},
			{ text: "Mei says 你好 twice: 你好.", characters: ["你", "好"] },
		]);
	});

	it("finds nothing in Latin text", async () => {
		expect(await linesPdfCannotDraw(["ÀÉÎÕÜ ß œ € … ‘’"])).toEqual([]);
	});
});
