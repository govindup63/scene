import {
	FORMATS,
	type FormatId,
	layout,
	type ScriptElement,
} from "@scene/script";

export interface PagePosition {
	// Both from 0.
	page: number;
	line: number;
}

export interface PageBreak {
	// The break sits just before this element.
	elementIndex: number;
	// The number printed on the new page, from 1.
	page: number;
	// Empty lines left at the foot of the sheet before the break.
	fill: number;
}

export interface PagePlan {
	pages: number;
	breaks: PageBreak[];
	// Empty lines left at the foot of the last sheet.
	lastFill: number;
	// Where each element's first line falls.
	starts: PagePosition[];
	// Just past the last line of the script.
	end: PagePosition;
	linesPerPage: number;
}

const squash = (text: string) => text.replace(/\s+/g, "");

// An element's text as layout() prints it, without spaces, which wrapping moves or drops.
function printed(element: ScriptElement, format: FormatId): string {
	const spec = FORMATS[format].elements[element.type];
	let text = element.content.map((run) => run.text).join("");
	if (element.type === "parenthetical") text = `(${text})`;
	if (spec.uppercase) text = text.toUpperCase();
	return squash(text);
}

// Lines layout() adds to a speech split across pages, which are not in the document.
const isAdded = (text: string) =>
	text === "(MORE)" || text.endsWith("(CONT'D)");

// Where layout() puts each element, and where the editor should show page breaks. layout() only
// gives lines, so each element is found again by reading its text off the lines in order. A
// break that falls inside an element moves to whichever edge of it leaves more of it together.
export function planPages(
	elements: ScriptElement[],
	format: FormatId,
): PagePlan {
	const profile = FORMATS[format];
	const linesPerPage = profile.linesPerPage;
	const pages = layout({ titlePage: {}, elements }, format);
	const count = elements.length;
	const starts: (PagePosition | undefined)[] = new Array(count);
	// The page of every line of each element.
	const linePages: number[][] = elements.map(() => []);

	let e = 0;
	let remaining =
		count > 0 ? printed(elements[0] as ScriptElement, format) : "";
	const next = () => {
		e++;
		remaining = e < count ? printed(elements[e] as ScriptElement, format) : "";
	};
	const claim = (page: number, line: number) => {
		starts[e] ??= { page, line };
		linePages[e]?.push(page);
	};

	for (const [page, lines] of pages.entries()) {
		for (const [line, laid] of lines.entries()) {
			if (e >= count) break;
			const text = squash(laid.text);
			if (text === "") {
				// A blank line, or the one line of an empty element.
				if (remaining === "" && starts[e] === undefined) {
					claim(page, line);
					next();
				}
				continue;
			}
			while (e < count) {
				if (remaining === "") {
					claim(page, line);
					next();
					continue;
				}
				if (remaining.startsWith(text)) {
					claim(page, line);
					remaining = remaining.slice(text.length);
					if (remaining === "") next();
					break;
				}
				if (isAdded(text)) break;
				// Out of step: give up on this element rather than on the rest of the script.
				claim(page, line);
				next();
			}
		}
	}

	const lastPage = Math.max(pages.length - 1, 0);
	const end = { page: lastPage, line: pages[lastPage]?.length ?? 0 };
	const placed = starts.map((start) => start ?? end);

	const boundaries: PageBreak[] = [];
	for (let page = 1; page < pages.length; page++) {
		let k = placed.findIndex((start) => start.page >= page);
		if (k === -1) k = count;
		const split = k - 1;
		const splitLines = linePages[split] ?? [];
		if (split >= 0 && splitLines.some((p) => p >= page)) {
			const before = splitLines.filter((p) => p < page).length;
			if (before <= splitLines.length - before) k = split;
		}
		if (k <= 0 || k >= count) continue;
		if (boundaries.some((b) => b.elementIndex === k)) continue;
		boundaries.push({ elementIndex: k, page: page + 1, fill: 0 });
	}

	// What each sheet holds in the editor, which is not quite layout()'s page when a break moved.
	const used = (from: number, to: number) => {
		let lines = 0;
		for (let i = from; i < to; i++) {
			const element = elements[i] as ScriptElement;
			if (i > from) lines += profile.elements[element.type].blankLinesBefore;
			lines += Math.max(linePages[i]?.length ?? 0, 1);
		}
		return lines;
	};
	let from = 0;
	const breaks = boundaries.map((boundary) => {
		const fill = Math.max(linesPerPage - used(from, boundary.elementIndex), 0);
		from = boundary.elementIndex;
		return { ...boundary, fill };
	});
	const lastFill =
		count === 0 ? 0 : Math.max(linesPerPage - used(from, count), 0);

	return {
		pages: pages.length,
		breaks,
		lastFill,
		starts: placed,
		end,
		linesPerPage,
	};
}

// A scene's length in eighths of a page, the way a production counts it: from its heading to
// the next heading (or the end), never less than one eighth.
export function sceneEighths(
	plan: PagePlan,
	elementIndex: number,
	nextElementIndex: number | null,
): number {
	const start = plan.starts[elementIndex] ?? plan.end;
	const end =
		nextElementIndex === null
			? plan.end
			: (plan.starts[nextElementIndex] ?? plan.end);
	const lines =
		(end.page - start.page) * plan.linesPerPage + end.line - start.line;
	return Math.max(1, Math.round((lines * 8) / plan.linesPerPage));
}

// 3 eighths as "3/8", 10 as "1 2/8", 16 as "2". Productions do not reduce 4/8 to 1/2.
export function formatEighths(eighths: number): string {
	const whole = Math.floor(eighths / 8);
	const rest = eighths % 8;
	if (whole === 0) return `${rest}/8`;
	return rest === 0 ? `${whole}` : `${whole} ${rest}/8`;
}
