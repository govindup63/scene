import { parseInline, sameMarks, serializeInline } from "./inline";
import {
	type ElementType,
	plainText,
	type Script,
	type ScriptElement,
	type TextRun,
	type TitlePage,
} from "./types";

const TITLE_KEYS: Record<string, keyof TitlePage | null> = {
	title: "title",
	credit: "credit",
	author: "authors",
	authors: "authors",
	source: "source",
	"draft date": "draftDate",
	contact: "contact",
	date: null,
	copyright: null,
	notes: null,
	revision: null,
};

const TITLE_ORDER: [keyof TitlePage, string][] = [
	["title", "Title"],
	["credit", "Credit"],
	["authors", "Author"],
	["source", "Source"],
	["draftDate", "Draft date"],
	["contact", "Contact"],
];

const SCENE_HEADING = /^(INT|EXT|EST|INT\.?\/EXT|I\/E)[.\s]/i;
const SHOT_NOTE = "[[shot]]";
const SENTINEL: ScriptElement = {
	type: "scene_heading",
	content: [{ text: "END" }],
};

function isBlank(line: string | undefined): boolean {
	return line === undefined || line.trim() === "";
}

function hasCasedLetter(text: string): boolean {
	return [...text].some((char) => char.toUpperCase() !== char.toLowerCase());
}

function isUpperCase(text: string): boolean {
	return hasCasedLetter(text) && text === text.toUpperCase();
}

function element(type: ElementType, source: string): ScriptElement {
	return { type, content: parseInline(source.trim()) };
}

function rawAction(line: string): ScriptElement {
	return { type: "action", content: line === "" ? [] : [{ text: line }] };
}

function isCentered(line: string): boolean {
	return (
		line.startsWith(">") &&
		line.endsWith("<") &&
		!line.endsWith("\\<") &&
		line.length > 1
	);
}

function isRawConstruct(line: string): boolean {
	return (
		line.startsWith("[[") ||
		line.startsWith("#") ||
		line.startsWith("=") ||
		line.startsWith("~") ||
		isCentered(line)
	);
}

function isDualMarked(line: string): boolean {
	return line.endsWith("^") && !line.endsWith("\\^");
}

function titleKey(line: string): { key: string; value: string } | null {
	const match = /^([A-Za-z][A-Za-z ]*?)\s*:(.*)$/.exec(line);
	if (!match) return null;
	return {
		key: (match[1] as string).toLowerCase().replace(/\s+/g, " "),
		value: (match[2] as string).trim(),
	};
}

function isTitleStart(line: string | undefined): boolean {
	if (line === undefined) return false;
	const entry = titleKey(line);
	return entry !== null && entry.key in TITLE_KEYS;
}

interface TitleResult {
	titlePage: TitlePage;
	unknown: ScriptElement[];
	next: number;
}

function parseTitlePage(lines: string[], start: number): TitleResult {
	const titlePage: TitlePage = {};
	const unknown: ScriptElement[] = [];
	const values: {
		field: keyof TitlePage | null;
		source: string;
		lines: string[];
	}[] = [];
	let i = start;
	while (i < lines.length && !isBlank(lines[i])) {
		const line = lines[i] as string;
		const entry = /^\s/.test(line) ? null : titleKey(line);
		if (entry) {
			const field = TITLE_KEYS[entry.key] ?? null;
			values.push({
				field,
				source: line.trim(),
				lines: entry.value === "" ? [] : [entry.value],
			});
		} else {
			values[values.length - 1]?.lines.push(line.trim());
		}
		i++;
	}
	for (const value of values) {
		if (value.field) {
			titlePage[value.field] = value.lines.join("\n");
		} else {
			unknown.push(rawAction(value.source));
			for (const line of value.lines.slice(
				titleKey(value.source)?.value ? 1 : 0,
			)) {
				unknown.push(rawAction(line));
			}
		}
	}
	return { titlePage, unknown, next: i };
}

// Everything that is not a recognised element type is kept as action holding its source text.
function lineAsAction(line: string): ScriptElement {
	if (line.startsWith("!")) return element("action", line.slice(1));
	if (isRawConstruct(line)) return rawAction(line);
	return element("action", line);
}

function parseSpeech(
	lines: string[],
	start: number,
	out: ScriptElement[],
): number {
	let i = start;
	const inSpeech = (line: string | undefined) =>
		line !== undefined && (line.trim() !== "" || /^\s{2,}$/.test(line));
	while (inSpeech(lines[i])) {
		const line = (lines[i] as string).trim();
		i++;
		if (line === "") continue;
		if (line.startsWith("(")) {
			if (line.endsWith(")") && line.length > 1) {
				out.push(element("parenthetical", line.slice(1, -1)));
				continue;
			}
			let end = i;
			while (
				inSpeech(lines[end]) &&
				!(lines[end] as string).trim().endsWith(")")
			)
				end++;
			if (inSpeech(lines[end])) {
				const joined = [line, ...lines.slice(i, end + 1).map((l) => l.trim())]
					.filter((l) => l !== "")
					.join(" ");
				out.push(element("parenthetical", joined.slice(1, -1)));
				i = end + 1;
				continue;
			}
		}
		out.push(element("dialogue", line));
	}
	return i;
}

function parseBoneyard(
	lines: string[],
	start: number,
	out: ScriptElement[],
): number {
	let i = start;
	while (i < lines.length) {
		const line = (lines[i] as string).trim();
		i++;
		if (line !== "") out.push(rawAction(line));
		if (line.includes("*/") && !(i - 1 === start && line.indexOf("*/") < 2))
			break;
	}
	return i;
}

function parseBody(lines: string[], start = 0): ScriptElement[] {
	const out: ScriptElement[] = [];
	let i = start;
	while (i < lines.length) {
		const raw = lines[i] as string;
		const line = raw.trim();
		if (line === "") {
			i++;
			continue;
		}
		if (line.startsWith("/*")) {
			i = parseBoneyard(lines, i, out);
			continue;
		}
		const nextBlank = isBlank(lines[i + 1]);
		i++;
		if (line.startsWith("@")) {
			const name = line.slice(1).trim();
			if (name !== "")
				out.push(
					element("character", isDualMarked(name) ? name.slice(0, -1) : name),
				);
			if (!nextBlank) i = parseSpeech(lines, i, out);
			continue;
		}
		if (line.startsWith("!")) {
			out.push(element("action", line.slice(1)));
		} else if (line.startsWith(".") && !line.startsWith("..")) {
			out.push(element("scene_heading", line.slice(1)));
		} else if (isCentered(line)) {
			out.push(rawAction(line));
		} else if (line.startsWith(">")) {
			out.push(element("transition", line.slice(1)));
		} else if (line.endsWith(SHOT_NOTE) && line.length > SHOT_NOTE.length) {
			out.push(element("shot", line.slice(0, -SHOT_NOTE.length)));
		} else if (isRawConstruct(line)) {
			out.push(rawAction(line));
		} else if (SCENE_HEADING.test(line)) {
			out.push(element("scene_heading", line));
		} else if (nextBlank && isUpperCase(line) && line.endsWith("TO:")) {
			out.push(element("transition", line));
		} else if (!nextBlank && isUpperCase(line.replace(/\(.*?\)/g, ""))) {
			out.push(
				element("character", isDualMarked(line) ? line.slice(0, -1) : line),
			);
			i = parseSpeech(lines, i, out);
			continue;
		} else {
			out.push(lineAsAction(line));
		}
		while (!isBlank(lines[i])) {
			const next = (lines[i] as string).trim();
			if (next.startsWith("/*")) {
				i = parseBoneyard(lines, i, out);
				continue;
			}
			out.push(lineAsAction(next));
			i++;
		}
	}
	return out;
}

export function parseFountain(text: string): Script {
	const lines = text
		.replace(/^\uFEFF/, "")
		.replace(/\r\n?/g, "\n")
		.split("\n");
	let start = 0;
	while (start < lines.length && isBlank(lines[start])) start++;
	if (!isTitleStart(lines[start]))
		return { titlePage: {}, elements: parseBody(lines, start) };
	const title = parseTitlePage(lines, start);
	return {
		titlePage: title.titlePage,
		elements: [...title.unknown, ...parseBody(lines, title.next)],
	};
}

function serializeTitlePage(titlePage: TitlePage): string {
	const lines: string[] = [];
	for (const [field, label] of TITLE_ORDER) {
		const value = titlePage[field];
		if (value === undefined) continue;
		const parts = value.split("\n");
		if (parts.length === 1)
			lines.push(value === "" ? `${label}:` : `${label}: ${value}`);
		else lines.push(`${label}:`, ...parts.map((part) => `    ${part}`));
	}
	return lines.join("\n");
}

// Escape the first or last character so a line does not trigger a Fountain rule. Only safe when
// that character is literal text rather than an emphasis delimiter or an escape.
function escapeFirst(text: string): string {
	return text === "" || "\\*_".includes(text[0] as string) ? text : `\\${text}`;
}

function escapeLast(text: string): string {
	if (text === "" || "\\*_".includes(text[text.length - 1] as string))
		return text;
	return `${text.slice(0, -1)}\\${text.slice(-1)}`;
}

function blockCandidates(item: ScriptElement): string[] {
	const text = serializeInline(item.content);
	switch (item.type) {
		case "scene_heading":
			return [text, `.${text}`, `.${escapeFirst(text)}`];
		case "action": {
			const [only] = item.content;
			const raw =
				item.content.length === 1 && only && sameMarks(only, { text: "" })
					? [only.text]
					: [];
			return [text, ...raw, `!${text}`];
		}
		case "transition":
			return [text, `>${text}`, `>${escapeLast(text)}`];
		case "shot":
			return [`${text} ${SHOT_NOTE}`, `${escapeFirst(text)} ${SHOT_NOTE}`];
		case "character":
			return [`@${text}`, `@${escapeLast(text)}`];
		default:
			return [];
	}
}

function speechLine(item: ScriptElement): string {
	const text = serializeInline(item.content);
	if (item.type === "parenthetical") return `(${text})`;
	return text.startsWith("(") ? escapeFirst(text) : text;
}

function speechCandidates(
	cue: ScriptElement | null,
	speech: ScriptElement[],
): string[] {
	const body = speech.map(speechLine);
	if (!cue) return [["@", ...body].join("\n")];
	const text = serializeInline(cue.content);
	return [text, `@${text}`, `@${escapeLast(text)}`].map((line) =>
		[line, ...body].join("\n"),
	);
}

function sameElements(a: ScriptElement[], b: ScriptElement[]): boolean {
	return (
		a.length === b.length &&
		a.every((item, i) => {
			const other = b[i] as ScriptElement;
			return (
				item.type === other.type &&
				item.content.length === other.content.length &&
				item.content.every((run: TextRun, j) => {
					const otherRun = other.content[j] as TextRun;
					return run.text === otherRun.text && sameMarks(run, otherRun);
				})
			);
		})
	);
}

const isSpeech = (item: ScriptElement | undefined) =>
	item !== undefined &&
	(item.type === "dialogue" || item.type === "parenthetical");

export function serializeFountain(script: Script): string {
	const blocks: string[] = [];
	const titleBlock = serializeTitlePage(script.titlePage);
	if (titleBlock !== "") blocks.push(titleBlock);
	const { elements } = script;
	let i = 0;
	while (i < elements.length) {
		const item = elements[i] as ScriptElement;
		let group: ScriptElement[];
		let candidates: string[];
		if (item.type === "character" && isSpeech(elements[i + 1])) {
			let end = i + 1;
			while (isSpeech(elements[end])) end++;
			group = elements.slice(i, end);
			candidates = speechCandidates(item, group.slice(1));
		} else if (isSpeech(item)) {
			let end = i;
			while (isSpeech(elements[end])) end++;
			group = elements.slice(i, end);
			candidates = speechCandidates(null, group);
		} else {
			group = [item];
			candidates = blockCandidates(item);
		}
		// Parse each candidate followed by a sentinel block, so a candidate that would also swallow
		// the blocks after it (an unclosed boneyard, say) is rejected.
		const opensDocument = blocks.length === 0;
		const expected = [...group, SENTINEL];
		const chosen = candidates.find((candidate) => {
			const text = `${candidate}\n\n.${plainText(SENTINEL.content)}`;
			const parsed = opensDocument
				? parseFountain(text)
				: { titlePage: {}, elements: parseBody(text.split("\n")) };
			return (
				Object.keys(parsed.titlePage).length === 0 &&
				sameElements(parsed.elements, expected)
			);
		});
		if (chosen === undefined) {
			throw new Error(`Cannot write element ${i} (${item.type}) as Fountain`);
		}
		blocks.push(chosen);
		i += group.length;
	}
	return blocks.length === 0 ? "" : `${blocks.join("\n\n")}\n`;
}
