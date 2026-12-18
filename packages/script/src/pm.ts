import { appendRun } from "./inline";
import type { ElementType, ScriptElement, TextRun } from "./types";

export interface PmMark {
	type: string;
	attrs?: Record<string, unknown>;
}

export interface PmInline {
	type: string;
	text?: string;
	marks?: PmMark[];
}

export interface PmBlock {
	type: string;
	content?: PmInline[];
}

export interface PmDoc {
	type: "doc";
	content?: PmBlock[];
}

const NODE_NAMES: Record<ElementType, string> = {
	scene_heading: "sceneHeading",
	action: "action",
	character: "character",
	dialogue: "dialogue",
	parenthetical: "parenthetical",
	transition: "transition",
	shot: "shot",
};

const ELEMENT_TYPES = new Map<string, ElementType>(
	Object.entries(NODE_NAMES).map(([type, name]) => [name, type as ElementType]),
);

const MARKS = ["bold", "italic", "underline"] as const;

function runToNode(run: TextRun): PmInline {
	const marks = MARKS.filter((mark) => run[mark]).map((type) => ({ type }));
	return marks.length === 0
		? { type: "text", text: run.text }
		: { type: "text", text: run.text, marks };
}

export function elementsToPm(elements: ScriptElement[]): PmDoc {
	if (elements.length === 0)
		return { type: "doc", content: [{ type: "action" }] };
	return {
		type: "doc",
		content: elements.map((element) => {
			const block: PmBlock = { type: NODE_NAMES[element.type] };
			const content = element.content
				.filter((run) => run.text !== "")
				.map(runToNode);
			if (content.length > 0) block.content = content;
			return block;
		}),
	};
}

export function pmToElements(doc: PmDoc): ScriptElement[] {
	return (doc.content ?? []).map((block) => {
		const content: TextRun[] = [];
		for (const node of block.content ?? []) {
			if (node.type !== "text" || !node.text) continue;
			const types = new Set((node.marks ?? []).map((mark) => mark.type));
			const run: TextRun = { text: node.text };
			for (const mark of MARKS) if (types.has(mark)) run[mark] = true;
			appendRun(content, run);
		}
		return { type: ELEMENT_TYPES.get(block.type) ?? "action", content };
	});
}
