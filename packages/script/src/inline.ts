import type { TextRun } from "./types";

type Mark = "bold" | "italic" | "underline";

type Token = { text: string } | { toggles: Mark[]; source: string };

const STAR_TOGGLES: Record<number, Mark[]> = {
	1: ["italic"],
	2: ["bold"],
	3: ["bold", "italic"],
};

function tokenize(source: string): Token[] {
	const tokens: Token[] = [];
	let i = 0;
	while (i < source.length) {
		const char = source[i] as string;
		if (char === "\\") {
			tokens.push({ text: source[i + 1] ?? "\\" });
			i += 2;
			continue;
		}
		if (char === "*" || char === "_") {
			let end = i;
			while (source[end] === char) end++;
			const length = end - i;
			const delimiter = source.slice(i, end);
			const toggles =
				char === "*"
					? STAR_TOGGLES[length]
					: length === 1
						? (["underline"] as Mark[])
						: undefined;
			tokens.push(
				toggles ? { toggles, source: delimiter } : { text: delimiter },
			);
			i = end;
			continue;
		}
		tokens.push({ text: char });
		i++;
	}
	return tokens;
}

// A delimiter whose mark is never closed is literal text. Demote the last offending delimiter
// and try again until every mark that opens also closes.
function balance(tokens: Token[]): Token[] {
	for (;;) {
		const open = new Map<Mark, number>();
		tokens.forEach((token, index) => {
			if (!("toggles" in token)) return;
			for (const mark of token.toggles) {
				if (open.has(mark)) open.delete(mark);
				else open.set(mark, index);
			}
		});
		if (open.size === 0) return tokens;
		const last = Math.max(...open.values());
		const token = tokens[last] as { source: string };
		tokens[last] = { text: token.source };
	}
}

export function parseInline(source: string): TextRun[] {
	const runs: TextRun[] = [];
	const marks = new Set<Mark>();
	for (const token of balance(tokenize(source))) {
		if ("toggles" in token) {
			for (const mark of token.toggles) {
				if (marks.has(mark)) marks.delete(mark);
				else marks.add(mark);
			}
			continue;
		}
		const run: TextRun = { text: token.text };
		if (marks.has("bold")) run.bold = true;
		if (marks.has("italic")) run.italic = true;
		if (marks.has("underline")) run.underline = true;
		appendRun(runs, run);
	}
	return runs;
}

export function sameMarks(a: TextRun, b: TextRun): boolean {
	return (
		a.bold === b.bold && a.italic === b.italic && a.underline === b.underline
	);
}

export function appendRun(runs: TextRun[], run: TextRun): void {
	if (run.text === "") return;
	const last = runs[runs.length - 1];
	if (last && sameMarks(last, run)) last.text += run.text;
	else runs.push(run);
}

function escapeMarks(text: string): string {
	return text.replace(/[\\*_]/g, (char) => `\\${char}`);
}

function starDelimiter(bold: boolean, italic: boolean): string {
	return (bold ? "**" : "") + (italic ? "*" : "");
}

export function serializeInline(runs: TextRun[]): string {
	let out = "";
	let bold = false;
	let italic = false;
	let underline = false;
	const moveTo = (
		nextBold: boolean,
		nextItalic: boolean,
		nextUnderline: boolean,
	) => {
		out += starDelimiter(bold !== nextBold, italic !== nextItalic);
		if (underline !== nextUnderline) out += "_";
		bold = nextBold;
		italic = nextItalic;
		underline = nextUnderline;
	};
	for (const run of runs) {
		if (run.text === "") continue;
		moveTo(run.bold === true, run.italic === true, run.underline === true);
		out += escapeMarks(run.text);
	}
	moveTo(false, false, false);
	return out;
}
