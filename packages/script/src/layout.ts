import { FORMATS } from "./formats";
import type {
	ElementLayout,
	FormatId,
	FormatProfile,
	LaidOutLine,
	Script,
	ScriptElement,
	TextRun,
} from "./types";
import { plainText } from "./types";

export interface Segment {
	text: string;
	bold: boolean;
	italic: boolean;
	underline: boolean;
}

/** A laid out line that keeps per-run marks, for the PDF renderer. */
export interface RichLine {
	indent: number;
	segments: Segment[];
}

interface Char {
	text: string;
	bold: boolean;
	italic: boolean;
	underline: boolean;
}

interface Block {
	type: ScriptElement["type"];
	lines: RichLine[];
	blankBefore: number;
}

const BLANK: RichLine = { indent: 0, segments: [] };

function toChars(content: TextRun[], parenthesise: boolean): Char[] {
	const chars: Char[] = content.flatMap((run) =>
		Array.from(run.text, (text) => ({
			text,
			bold: run.bold === true,
			italic: run.italic === true,
			underline: run.underline === true,
		})),
	);
	if (!parenthesise) return chars;
	const first = chars[0] ?? {
		text: "",
		bold: false,
		italic: false,
		underline: false,
	};
	const last = chars[chars.length - 1] ?? first;
	return [{ ...first, text: "(" }, ...chars, { ...last, text: ")" }];
}

function wrap(chars: Char[], width: number): Char[][] {
	const lines: Char[][] = [];
	let line: Char[] = [];
	let i = 0;
	while (i < chars.length) {
		if ((chars[i] as Char).text === " ") {
			i++;
			continue;
		}
		const space =
			i > 0 && chars[i - 1]?.text === " " ? (chars[i - 1] as Char) : null;
		let end = i;
		while (end < chars.length && (chars[end] as Char).text !== " ") end++;
		let word = chars.slice(i, end);
		i = end;
		while (word.length > width) {
			if (line.length > 0) lines.push(line);
			lines.push(word.slice(0, width));
			line = [];
			word = word.slice(width);
		}
		if (word.length === 0) continue;
		if (line.length === 0) {
			line = word;
		} else if (line.length + 1 + word.length <= width) {
			line = [...line, space ?? { ...(word[0] as Char), text: " " }, ...word];
		} else {
			lines.push(line);
			line = word;
		}
	}
	if (line.length > 0 || lines.length === 0) lines.push(line);
	return lines;
}

function toSegments(chars: Char[], uppercase: boolean): Segment[] {
	const segments: Segment[] = [];
	for (const char of chars) {
		const text = uppercase ? char.text.toUpperCase() : char.text;
		const last = segments[segments.length - 1];
		if (
			last &&
			last.bold === char.bold &&
			last.italic === char.italic &&
			last.underline === char.underline
		) {
			last.text += text;
		} else {
			segments.push({ ...char, text });
		}
	}
	return segments;
}

function lineLength(segments: Segment[]): number {
	return segments.reduce(
		(sum, segment) => sum + Array.from(segment.text).length,
		0,
	);
}

function placeLine(segments: Segment[], spec: ElementLayout): RichLine {
	const length = lineLength(segments);
	let indent = spec.indent;
	if (spec.align === "right") indent += Math.max(spec.width - length, 0);
	if (spec.align === "center")
		indent += Math.max(Math.floor((spec.width - length) / 2), 0);
	return { indent, segments };
}

function plainLine(text: string, spec: ElementLayout): RichLine {
	return placeLine(
		[{ text, bold: false, italic: false, underline: false }],
		spec,
	);
}

function toBlock(element: ScriptElement, profile: FormatProfile): Block {
	const spec = profile.elements[element.type];
	const chars = toChars(element.content, element.type === "parenthetical");
	return {
		type: element.type,
		blankBefore: spec.blankLinesBefore,
		lines: wrap(chars, spec.width).map((line) =>
			placeLine(toSegments(line, spec.uppercase), spec),
		),
	};
}

const isSpeech = (element: ScriptElement | undefined) =>
	element !== undefined &&
	(element.type === "dialogue" || element.type === "parenthetical");

interface SpeechLine {
	line: RichLine;
	blanksBefore: number;
	/** A parenthetical line, which must not be the last line before a page break. */
	glue: boolean;
}

function paginate(
	elements: ScriptElement[],
	profile: FormatProfile,
): RichLine[][] {
	const pages: RichLine[][] = [];
	const capacity = profile.linesPerPage;
	let page: RichLine[] = [];
	const room = () => capacity - page.length;
	const newPage = () => {
		pages.push(page);
		page = [];
	};
	const spacing = (blanks: number) => (page.length === 0 ? 0 : blanks);
	const push = (line: RichLine) => {
		if (room() <= 0) newPage();
		page.push(line);
	};
	const place = (lines: RichLine[], blanksBefore: number) => {
		for (let n = spacing(blanksBefore); n > 0 && room() > 0; n--)
			page.push(BLANK);
		for (const line of lines) push(line);
	};
	const blocks = elements.map((element) => toBlock(element, profile));

	let i = 0;
	while (i < blocks.length) {
		const block = blocks[i] as Block;
		const element = elements[i] as ScriptElement;
		if (element.type === "character" && isSpeech(elements[i + 1])) {
			let end = i + 1;
			while (isSpeech(elements[end])) end++;
			placeSpeech(element, block, blocks.slice(i + 1, end));
			i = end;
			continue;
		}
		const next = blocks[i + 1];
		const keepWithNext =
			(block.type === "scene_heading" ||
				block.type === "shot" ||
				block.type === "character") &&
			next
				? next.blankBefore + 1
				: 0;
		const needed =
			spacing(block.blankBefore) +
			(keepWithNext > 0 ? block.lines.length + keepWithNext : 1);
		if (needed > room() && page.length > 0) newPage();
		place(block.lines, block.blankBefore);
		i++;
	}
	if (page.length > 0) pages.push(page);
	return pages;

	function placeSpeech(cueElement: ScriptElement, cue: Block, speech: Block[]) {
		const characterSpec = profile.elements.character;
		const lines: SpeechLine[] = speech.flatMap((block) =>
			block.lines.map((line, n) => ({
				line,
				blanksBefore: n === 0 ? block.blankBefore : 0,
				glue: block.type === "parenthetical",
			})),
		);
		const cost = (from: number, to: number) =>
			lines
				.slice(from, to)
				.reduce((sum, entry) => sum + entry.blanksBefore + 1, 0);
		// Lines from `from` up to and including the next line that may end a page.
		const chunkEnd = (from: number) => {
			let end = from;
			while (end < lines.length - 1 && lines[end]?.glue) end++;
			return end + 1;
		};

		const whole =
			spacing(cue.blankBefore) + cue.lines.length + cost(0, lines.length);
		const opening =
			spacing(cue.blankBefore) + cue.lines.length + cost(0, chunkEnd(0)) + 1;
		if (whole > room() && opening > room() && page.length > 0) newPage();
		place(cue.lines, cue.blankBefore);

		const cueText = plainText(cueElement.content).trim();
		const contd = `${(characterSpec.uppercase ? cueText.toUpperCase() : cueText).replace(/\s*\(CONT'D\)$/i, "")} (CONT'D)`;
		let placedSinceCue = false;
		let k = 0;
		while (k < lines.length) {
			if (cost(k, lines.length) <= room()) {
				for (const entry of lines.slice(k))
					place([entry.line], entry.blanksBefore);
				return;
			}
			const end = chunkEnd(k);
			if (cost(k, end) + 1 <= room()) {
				for (const entry of lines.slice(k, end))
					place([entry.line], entry.blanksBefore);
				placedSinceCue = true;
				k = end;
			} else if (placedSinceCue) {
				page.push(plainLine("(MORE)", characterSpec));
				newPage();
				page.push(plainLine(contd, characterSpec));
				placedSinceCue = false;
			} else {
				const entry = lines[k] as SpeechLine;
				place([entry.line], entry.blanksBefore);
				k++;
			}
		}
	}
}

export function layoutRich(script: Script, format: FormatId): RichLine[][] {
	return paginate(script.elements, FORMATS[format]);
}

function every(segments: Segment[], mark: "bold" | "underline"): boolean {
	const visible = segments.filter((segment) => segment.text.trim() !== "");
	return visible.length > 0 && visible.every((segment) => segment[mark]);
}

export function layout(script: Script, format: FormatId): LaidOutLine[][] {
	return layoutRich(script, format).map((page) =>
		page.map((line) => {
			const out: LaidOutLine = {
				text: line.segments.map((segment) => segment.text).join(""),
				indent: line.indent,
			};
			if (every(line.segments, "bold")) out.bold = true;
			if (every(line.segments, "underline")) out.underline = true;
			return out;
		}),
	);
}

export function pageCount(elements: ScriptElement[], format: FormatId): number {
	return paginate(elements, FORMATS[format]).length;
}
