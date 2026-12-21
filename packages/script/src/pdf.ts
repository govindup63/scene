import {
	PageSizes,
	PDFDocument,
	type PDFFont,
	type PDFPage,
	StandardFonts,
} from "pdf-lib";
import { layoutRich, type Segment } from "./layout";
import type { FormatId, Script, TitlePage } from "./types";

const FONT_SIZE = 12;
const CHAR_WIDTH = 7.2;
const LINE_HEIGHT = 12;
// Distance from the top of a 12 pt line to the Courier baseline.
const BASELINE = 9;
const LEFT = 108;
const RIGHT = 540;
const TOP = 792 - 72;
const PAGE_NUMBER_Y = 792 - 36 - LINE_HEIGHT + (LINE_HEIGHT - BASELINE);
const TITLE_ROW = 18;
const ROWS = 55;

interface Fonts {
	regular: PDFFont;
	bold: PDFFont;
	italic: PDFFont;
	boldItalic: PDFFont;
}

function rowY(row: number): number {
	return TOP - row * LINE_HEIGHT - BASELINE;
}

function fontFor(
	fonts: Fonts,
	segment: Pick<Segment, "bold" | "italic">,
): PDFFont {
	if (segment.bold && segment.italic) return fonts.boldItalic;
	if (segment.bold) return fonts.bold;
	if (segment.italic) return fonts.italic;
	return fonts.regular;
}

function drawSegments(
	page: PDFPage,
	fonts: Fonts,
	segments: Segment[],
	x: number,
	y: number,
	clean: (text: string) => string,
) {
	let cursor = x;
	for (const segment of segments) {
		const text = clean(segment.text);
		const width = Array.from(text).length * CHAR_WIDTH;
		if (text !== "") {
			page.drawText(text, {
				x: cursor,
				y,
				size: FONT_SIZE,
				font: fontFor(fonts, segment),
			});
		}
		if (segment.underline && text.trim() !== "") {
			page.drawLine({
				start: { x: cursor, y: y - 2 },
				end: { x: cursor + width, y: y - 2 },
				thickness: 0.6,
			});
		}
		cursor += width;
	}
}

function plain(text: string): Segment[] {
	return [{ text, bold: false, italic: false, underline: false }];
}

function hasTitlePage(titlePage: TitlePage): boolean {
	return Object.values(titlePage).some(
		(value) => value !== undefined && value.trim() !== "",
	);
}

function drawTitlePage(
	doc: PDFDocument,
	fonts: Fonts,
	titlePage: TitlePage,
	clean: (text: string) => string,
) {
	const page = doc.addPage(PageSizes.Letter);
	const center = (LEFT + RIGHT) / 2;
	const centred = (text: string, row: number) => {
		const value = clean(text);
		drawSegments(
			page,
			fonts,
			plain(value),
			center - (Array.from(value).length * CHAR_WIDTH) / 2,
			rowY(row),
			(t) => t,
		);
	};
	let row = TITLE_ROW;
	const block = (
		value: string | undefined,
		transform: (line: string) => string = (line) => line,
	) => {
		if (value === undefined || value === "") return;
		for (const line of value.split("\n")) centred(transform(line), row++);
		row++;
	};
	block(titlePage.title, (line) => line.toUpperCase());
	block(titlePage.credit);
	block(titlePage.authors);
	block(titlePage.source);

	const contact = titlePage.contact?.split("\n") ?? [];
	const bottom = ROWS - Math.max(contact.length, 1);
	contact.forEach((line, n) => {
		drawSegments(page, fonts, plain(line), LEFT, rowY(bottom + n), clean);
	});
	if (titlePage.draftDate) {
		const date = clean(titlePage.draftDate.replace(/\n/g, " "));
		drawSegments(
			page,
			fonts,
			plain(date),
			RIGHT - Array.from(date).length * CHAR_WIDTH,
			rowY(bottom),
			(t) => t,
		);
	}
}

// The PDF standard Courier draws only Western European characters (the WinAnsi set). Anything
// else prints as a question mark. Every face covers the same set, so the regular one stands for
// all four.
let courierSet: Promise<Set<number>> | null = null;

function courierCharacters(): Promise<Set<number>> {
	courierSet ??= PDFDocument.create()
		.then((doc) => doc.embedFont(StandardFonts.Courier))
		.then((font) => new Set(font.getCharacterSet()));
	return courierSet;
}

// The lines a PDF would print with question marks in them, each with the characters Courier
// cannot draw, in the order they first appear.
export async function linesPdfCannotDraw(
	lines: string[],
): Promise<{ text: string; characters: string[] }[]> {
	const supported = await courierCharacters();
	const found: { text: string; characters: string[] }[] = [];
	for (const text of lines) {
		const characters = [
			...new Set(
				Array.from(text).filter(
					(char) =>
						!/\s/.test(char) && !supported.has(char.codePointAt(0) ?? 0),
				),
			),
		];
		if (characters.length > 0) found.push({ text, characters });
	}
	return found;
}

export async function renderPdf(
	script: Script,
	format: FormatId,
): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	doc.setTitle(script.titlePage.title?.replace(/\n/g, " ") || "Untitled");
	const fonts: Fonts = {
		regular: await doc.embedFont(StandardFonts.Courier),
		bold: await doc.embedFont(StandardFonts.CourierBold),
		italic: await doc.embedFont(StandardFonts.CourierOblique),
		boldItalic: await doc.embedFont(StandardFonts.CourierBoldOblique),
	};
	const supported = new Set(fonts.regular.getCharacterSet());
	const clean = (text: string) =>
		Array.from(text, (char) =>
			supported.has(char.codePointAt(0) ?? 0) ? char : "?",
		).join("");

	if (hasTitlePage(script.titlePage))
		drawTitlePage(doc, fonts, script.titlePage, clean);

	layoutRich(script, format).forEach((lines, index) => {
		const page = doc.addPage(PageSizes.Letter);
		lines.forEach((line, row) => {
			drawSegments(
				page,
				fonts,
				line.segments,
				LEFT + line.indent * CHAR_WIDTH,
				rowY(row),
				clean,
			);
		});
		if (index > 0) {
			const number = `${index + 1}.`;
			drawSegments(
				page,
				fonts,
				plain(number),
				RIGHT - number.length * CHAR_WIDTH,
				PAGE_NUMBER_Y,
				(t) => t,
			);
		}
	});
	return doc.save();
}
