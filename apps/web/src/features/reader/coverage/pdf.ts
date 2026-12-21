import { PageSizes, PDFDocument, StandardFonts } from "pdf-lib";
import { readLine } from "../ask/Exchanges";
import type { CoverageReport } from "./coverage";
import { BYLINE, SECTION_TITLES, sectionText } from "./report";

// renderPdf in @scene/script lays out script elements, not prose, so coverage has its own small
// PDF: the same Courier faces, page, and margins as the exported script, 60 columns a line.
const FONT_SIZE = 12;
const LINE_HEIGHT = 12;
const BASELINE = 9;
const LEFT = 108;
const TOP = 792 - 72;
const ROWS = 55;
const COLUMNS = 60;

// Breaks prose into lines of at most `width` characters at spaces, keeping the writer's own line
// breaks. A word longer than a line is cut.
export function proseLines(text: string, width: number): string[] {
	const lines: string[] = [];
	for (const paragraph of text.split("\n")) {
		let line = "";
		for (const word of paragraph.split(/\s+/).filter(Boolean)) {
			let rest = word;
			while (rest.length > width) {
				if (line) lines.push(line);
				lines.push(rest.slice(0, width));
				rest = rest.slice(width);
				line = "";
			}
			if (!line) line = rest;
			else if (line.length + 1 + rest.length <= width) line += ` ${rest}`;
			else {
				lines.push(line);
				line = rest;
			}
		}
		lines.push(line);
	}
	return lines;
}

type Row = { text: string; bold: boolean };

// Every paragraph the coverage PDF prints, for checking before it is made.
export function coverageLines(report: CoverageReport): string[] {
	return [
		report.title.toUpperCase(),
		...report.sections.flatMap((section) =>
			sectionText(section.segments).split("\n"),
		),
	];
}

export async function coveragePdf(report: CoverageReport): Promise<Uint8Array> {
	const doc = await PDFDocument.create();
	doc.setTitle(`${report.title}: coverage`);
	const regular = await doc.embedFont(StandardFonts.Courier);
	const bold = await doc.embedFont(StandardFonts.CourierBold);
	const supported = new Set(regular.getCharacterSet());
	const clean = (text: string) =>
		Array.from(text, (char) =>
			supported.has(char.codePointAt(0) ?? 0) ? char : "?",
		).join("");

	const rows: Row[] = [];
	const add = (text: string, isBold = false) => {
		for (const line of proseLines(text, COLUMNS))
			rows.push({ text: line, bold: isBold });
	};
	add(report.title.toUpperCase(), true);
	add(BYLINE);
	for (const section of report.sections) {
		rows.push({ text: "", bold: false });
		add(SECTION_TITLES[section.name], true);
		rows.push({ text: "", bold: false });
		add(sectionText(section.segments));
	}
	if (report.read) {
		rows.push({ text: "", bold: false });
		add(readLine(report.read));
	}

	for (let start = 0; start < rows.length; start += ROWS) {
		const page = doc.addPage(PageSizes.Letter);
		rows.slice(start, start + ROWS).forEach((row, index) => {
			if (!row.text) return;
			page.drawText(clean(row.text), {
				x: LEFT,
				y: TOP - index * LINE_HEIGHT - BASELINE,
				size: FONT_SIZE,
				font: row.bold ? bold : regular,
			});
		});
	}
	return doc.save();
}
