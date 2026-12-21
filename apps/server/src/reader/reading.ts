import { createHash } from "node:crypto";
import {
	type FormatId,
	listScenes,
	normalizeCharacterName,
	type PmDoc,
	pageCount,
	pmToElements,
	type ScriptElement,
} from "@scene/script";
import {
	characterNameKey,
	type ReaderAnchor,
	type ReadSummary,
} from "@scene/shared";
import { yXmlFragmentToProsemirrorJSON } from "y-prosemirror";
import * as Y from "yjs";

// The reading is what the Reader is given to read: every script element with a label `[eN]`
// (N is the element's position, counting from 1), then the text of the project's boards with
// labels `[bN]`. When it does not fit the model, it keeps the scenes nearest the writer and an
// outline of the rest, and `summary.left_out` says what is missing.

export const READING_OPEN = "<reading>";
export const READING_CLOSE = "</reading>";

const ELEMENT_NAMES: Record<ScriptElement["type"], string> = {
	scene_heading: "heading",
	action: "Action",
	character: "Character cue",
	dialogue: "Dialogue",
	parenthetical: "Parenthetical",
	transition: "Transition",
	shot: "Shot",
};

export interface ScriptLine {
	index: number;
	label: string;
	type: ScriptElement["type"];
	text: string;
	sceneNumber: number | null;
	// The cue a dialogue or parenthetical belongs to, as written.
	speaker: string | null;
}

export interface BoardSource {
	id: string;
	name: string;
	doc: Y.Doc;
}

export interface CharacterSource {
	id: string;
	name: string;
}

export type LabelTarget =
	| { kind: "script"; line: ScriptLine }
	| { kind: "board"; boardId: string; itemId: string; label: string };

export interface BoardEntry {
	label: string;
	boardId: string;
	itemId: string;
	type: string;
	characterId: string | null;
	text: string;
	chip: string;
	isDescribedImage: boolean;
	isTranscript: boolean;
}

export interface Reading {
	text: string;
	summary: ReadSummary;
	lines: ScriptLine[];
	labels: Map<string, LabelTarget>;
}

export function estimateTokens(text: string): number {
	return Math.ceil(text.length / 3);
}

export function lineHash(text: string): string {
	return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

// Material can never close the reading early or forge a label.
export function asMaterial(text: string): string {
	return text
		.replace(/<(\/?\s*reading)/gi, "‹$1")
		.replace(/\[([eb]\d+)\]/gi, "($1)")
		.replace(/\r?\n/g, " / ");
}

export function scriptElements(doc: Y.Doc): ScriptElement[] {
	return pmToElements(
		yXmlFragmentToProsemirrorJSON(doc.getXmlFragment("content")) as PmDoc,
	);
}

export function plain(element: ScriptElement): string {
	return element.content.map((run) => run.text).join("");
}

export function scriptLines(elements: ScriptElement[]): ScriptLine[] {
	let scene: number | null = null;
	let speaker: string | null = null;
	return elements.map((element, index) => {
		const text = plain(element);
		if (element.type === "scene_heading") scene = (scene ?? 0) + 1;
		if (element.type === "character") speaker = text.trim();
		else if (element.type !== "dialogue" && element.type !== "parenthetical") {
			speaker = null;
		}
		return {
			index,
			label: `e${index + 1}`,
			type: element.type,
			text,
			sceneNumber: scene,
			speaker:
				element.type === "dialogue" || element.type === "parenthetical"
					? speaker
					: null,
		};
	});
}

export function renderLine(line: ScriptLine): string {
	const text = asMaterial(line.text);
	if (line.type === "scene_heading") {
		return `[${line.label}] Scene ${line.sceneNumber} heading: ${text}`;
	}
	const where =
		line.sceneNumber === null ? "before scene 1" : `scene ${line.sceneNumber}`;
	const who = line.speaker ? `${asMaterial(line.speaker)}, ` : "";
	return `[${line.label}] ${ELEMENT_NAMES[line.type]} (${who}${where}): ${text}`;
}

export function scriptChip(line: ScriptLine): string {
	const scene =
		line.sceneNumber === null ? "Before Sc. 1" : `Sc. ${line.sceneNumber}`;
	if (line.speaker) return `${scene}, ${normalizeCharacterName(line.speaker)}`;
	if (line.type === "character") {
		return `${scene}, ${normalizeCharacterName(line.text)}`;
	}
	return scene;
}

export function anchorFor(doc: Y.Doc, index: number): ReaderAnchor {
	return Y.relativePositionToJSON(
		Y.createRelativePositionFromTypeIndex(doc.getXmlFragment("content"), index),
	) as ReaderAnchor;
}

// The element an anchor falls in: the anchor may point between elements or into an element's
// text. Null when it no longer resolves.
export function elementIndexAt(
	doc: Y.Doc,
	anchor: ReaderAnchor,
): number | null {
	const fragment = doc.getXmlFragment("content");
	let absolute: Y.AbsolutePosition | null = null;
	try {
		absolute = Y.createAbsolutePositionFromRelativePosition(
			Y.createRelativePositionFromJSON(anchor),
			doc,
		);
	} catch {
		return null;
	}
	if (!absolute) return null;
	if (absolute.type === fragment) {
		return Math.min(absolute.index, Math.max(fragment.length - 1, 0));
	}
	let type: Y.AbstractType<unknown> | null = absolute.type;
	while (type && type.parent !== fragment) {
		type = type.parent as Y.AbstractType<unknown> | null;
	}
	if (!type) return null;
	const index = fragment.toArray().indexOf(type as Y.XmlElement);
	return index === -1 ? null : index;
}

// The offset into an element's text, when the anchor points into it.
export function textOffsetAt(doc: Y.Doc, anchor: ReaderAnchor): number | null {
	try {
		const absolute = Y.createAbsolutePositionFromRelativePosition(
			Y.createRelativePositionFromJSON(anchor),
			doc,
		);
		return absolute && absolute.type instanceof Y.XmlText
			? absolute.index
			: null;
	} catch {
		return null;
	}
}

function firstWords(text: string, limit = 40): string {
	const clean = text.replace(/\s+/g, " ").trim();
	if (clean.length <= limit) return clean;
	const cut = clean.slice(0, limit);
	const space = cut.lastIndexOf(" ");
	return `${space > 10 ? cut.slice(0, space) : cut}…`;
}

function str(value: unknown): string {
	return typeof value === "string" ? value : "";
}

export function boardItems(
	boards: BoardSource[],
	characters: CharacterSource[],
): BoardEntry[] {
	const nameOf = new Map(characters.map((c) => [c.id, c.name]));
	const entries: BoardEntry[] = [];
	for (const board of boards) {
		const raw = Object.values(board.doc.getMap("items").toJSON()) as Record<
			string,
			unknown
		>[];
		raw.sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0));
		const fileNames = new Map(
			raw.map((item) => [str(item.id), str(item.fileName)]),
		);
		for (const item of raw) {
			const id = str(item.id);
			const characterId = str(item.characterId) || null;
			const owner = characterId ? nameOf.get(characterId) : undefined;
			const inFrame = owner ? ` in ${asMaterial(owner)}'s frame` : "";
			let text = "";
			let chip = "";
			let isDescribedImage = false;
			let isTranscript = false;
			switch (item.type) {
				case "text": {
					const body = str(item.text).trim();
					if (!body) continue;
					chip = firstWords(body);
					if (item.source === "transcript") {
						isTranscript = true;
						const audio = fileNames.get(str(item.sourceItemId)) ?? "";
						text = `Transcript of the audio "${asMaterial(audio)}"${inFrame}: ${asMaterial(body)}`;
					} else {
						text = `Note${inFrame}: ${asMaterial(body)}`;
					}
					break;
				}
				case "link": {
					const title = str(item.title) || str(item.url);
					chip = firstWords(title);
					text = `Link${inFrame}: ${asMaterial(str(item.title))} (${asMaterial(str(item.url))})`;
					break;
				}
				case "image": {
					const description = str(item.description).trim();
					isDescribedImage = description !== "";
					chip = firstWords(description || str(item.fileName));
					text = description
						? `Image "${asMaterial(str(item.fileName))}"${inFrame}, described as: ${asMaterial(description)}`
						: `Image "${asMaterial(str(item.fileName))}"${inFrame}, not described`;
					break;
				}
				case "audio":
				case "attachment":
					chip = firstWords(str(item.fileName));
					text = `${item.type === "audio" ? "Audio" : "Attachment"} "${asMaterial(str(item.fileName))}"${inFrame}`;
					break;
				case "character": {
					const name = nameOf.get(str(item.characterRef));
					if (!name) continue;
					chip = name;
					text = `Character frame for ${asMaterial(name)}`;
					break;
				}
				default:
					continue;
			}
			entries.push({
				label: "",
				boardId: board.id,
				itemId: id,
				type: str(item.type),
				characterId,
				text,
				chip,
				isDescribedImage,
				isTranscript,
			});
		}
	}
	entries.forEach((entry, index) => {
		entry.label = `b${index + 1}`;
	});
	return entries;
}

interface Block {
	sceneNumber: number | null;
	lines: ScriptLine[];
}

function blocksOf(lines: ScriptLine[]): Block[] {
	const blocks: Block[] = [];
	for (const line of lines) {
		const last = blocks.at(-1);
		if (!last || line.type === "scene_heading") {
			blocks.push({ sceneNumber: line.sceneNumber, lines: [line] });
		} else {
			last.lines.push(line);
		}
	}
	return blocks;
}

export interface ReadingInput {
	title: string;
	format: FormatId;
	elements: ScriptElement[];
	boards: BoardSource[];
	characters: CharacterSource[];
	// The element the writer is at, used to choose what to keep when the reading does not fit.
	focus: number | null;
	budgetTokens: number;
	includeBoards: boolean;
}

export function buildReading(input: ReadingInput): Reading {
	const lines = scriptLines(input.elements);
	const totalScenes = listScenes(input.elements).length;
	const blocks = blocksOf(lines);
	const entries = input.includeBoards
		? boardItems(input.boards, input.characters)
		: [];
	const pages =
		lines.length === 0 ? 0 : pageCount(input.elements, input.format);
	const header = `Script "${asMaterial(input.title)}", ${pages} ${pages === 1 ? "page" : "pages"}, ${totalScenes} ${totalScenes === 1 ? "scene" : "scenes"}.`;

	const rendered = blocks.map((block) =>
		block.lines.map(renderLine).join("\n"),
	);
	const outline = blocks.map((block) =>
		block.lines[0]?.type === "scene_heading" ? renderLine(block.lines[0]) : "",
	);
	const boardNames = new Map(input.boards.map((b) => [b.id, b.name]));
	const entryLines = entries.map((entry) => `[${entry.label}] ${entry.text}`);

	const cost = (text: string) => estimateTokens(text) + 1;
	const fixed = cost(READING_OPEN) + cost(READING_CLOSE) + cost(header) + 40;
	const full =
		fixed +
		rendered.reduce((sum, text) => sum + cost(text), 0) +
		entryLines.reduce((sum, text) => sum + cost(text) + 3, 0);

	let kept = new Set(blocks.map((_, index) => index));
	let keptEntries = entries.length;
	let partial: { block: number; count: number } | null = null;
	if (full > input.budgetTokens) {
		const centre = Math.max(
			0,
			blocks.findIndex((block) =>
				block.lines.some((line) => line.index === input.focus),
			),
		);
		kept = new Set();
		let used =
			fixed +
			outline.reduce((sum, text) => sum + (text ? cost(text) : 0), 0) +
			20;
		const order = [centre];
		for (let step = 1; order.length < blocks.length; step++) {
			if (centre + step < blocks.length) order.push(centre + step);
			if (centre - step >= 0) order.push(centre - step);
		}
		for (const index of order) {
			const extra =
				cost(rendered[index] ?? "") -
				(outline[index] ? cost(outline[index]) : 0);
			if (used + extra > input.budgetTokens) {
				if (kept.size === 0) {
					const block = blocks[index] as Block;
					let count = 0;
					for (const line of block.lines) {
						const lineCost = cost(renderLine(line));
						if (used + lineCost > input.budgetTokens) break;
						used += lineCost;
						count++;
					}
					partial = { block: index, count };
				}
				break;
			}
			used += extra;
			kept.add(index);
		}
		keptEntries = 0;
		if (!partial) {
			for (const text of entryLines) {
				if (used + cost(text) + 3 > input.budgetTokens) break;
				used += cost(text) + 3;
				keptEntries++;
			}
		}
	}

	const parts: string[] = [READING_OPEN, header];
	const outlined: string[] = [];
	blocks.forEach((block, index) => {
		if (kept.has(index)) parts.push(rendered[index] ?? "");
		else if (partial?.block === index) {
			parts.push(
				block.lines.slice(0, partial.count).map(renderLine).join("\n"),
			);
		} else if (outline[index]) outlined.push(outline[index] as string);
	});
	if (outlined.length > 0) {
		parts.push(
			"Outline of the scenes left out of this reading (headings only):",
			...outlined,
		);
	}
	let currentBoard: string | null = null;
	entries.slice(0, keptEntries).forEach((entry, index) => {
		if (entry.boardId !== currentBoard) {
			currentBoard = entry.boardId;
			parts.push(`Board "${asMaterial(boardNames.get(entry.boardId) ?? "")}":`);
		}
		parts.push(entryLines[index] ?? "");
	});
	parts.push(READING_CLOSE);

	const keptBlocks = blocks.filter((_, index) => kept.has(index));
	const keptScenes = keptBlocks.filter((block) => block.sceneNumber !== null);
	const labels = new Map<string, LabelTarget>();
	for (const block of keptBlocks) {
		for (const line of block.lines)
			labels.set(line.label, { kind: "script", line });
	}
	blocks.forEach((block, index) => {
		const first = block.lines[0];
		if (partial?.block === index) {
			for (const line of block.lines.slice(0, partial.count)) {
				labels.set(line.label, { kind: "script", line });
			}
		} else if (!kept.has(index) && first?.type === "scene_heading") {
			labels.set(first.label, { kind: "script", line: first });
		}
	});
	const usedEntries = entries.slice(0, keptEntries);
	for (const entry of usedEntries) {
		labels.set(entry.label, {
			kind: "board",
			boardId: entry.boardId,
			itemId: entry.itemId,
			label: entry.chip,
		});
	}

	const sentences: string[] = [];
	if (partial) {
		const scene = blocks[partial.block]?.sceneNumber;
		sentences.push(
			scene === null || scene === undefined
				? "The Reader could only read part of the script with this model."
				: `The Reader could only read part of scene ${scene} of ${totalScenes} with this model.`,
		);
	} else if (keptBlocks.length < blocks.length) {
		const numbers = keptScenes.map((block) => block.sceneNumber as number);
		sentences.push(
			numbers.length === 0
				? `The Reader could only read the opening before scene 1 of ${totalScenes} with this model.`
				: `The Reader could only read scenes ${Math.min(...numbers)} to ${Math.max(...numbers)} of ${totalScenes} with this model.`,
		);
	}
	if (keptEntries < entries.length) {
		sentences.push(
			keptEntries === 0
				? `It left out all ${entries.length} board items.`
				: `It left out ${entries.length - keptEntries} of ${entries.length} board items.`,
		);
	}

	return {
		text: parts.join("\n"),
		summary: {
			pages,
			scenes: partial
				? blocks[partial.block]?.sceneNumber
					? 1
					: 0
				: keptScenes.length,
			boards: new Set(usedEntries.map((entry) => entry.boardId)).size,
			images: usedEntries.filter((entry) => entry.isDescribedImage).length,
			transcripts: usedEntries.filter((entry) => entry.isTranscript).length,
			left_out: sentences.length > 0 ? sentences.join(" ") : null,
		},
		lines,
		labels,
	};
}

// The dialogue a character has spoken, matched by cue name, ignoring extensions like (V.O.).
export function linesOf(lines: ScriptLine[], name: string): ScriptLine[] {
	const key = characterNameKey(name);
	return lines.filter(
		(line) =>
			line.type === "dialogue" &&
			line.speaker !== null &&
			characterNameKey(normalizeCharacterName(line.speaker)) === key,
	);
}

function xmlText(element: Y.XmlElement): string {
	return element
		.toArray()
		.map((child) =>
			child instanceof Y.XmlText
				? (child.toDelta() as { insert: unknown }[])
						.map((piece) =>
							typeof piece.insert === "string" ? piece.insert : "",
						)
						.join("")
				: "",
		)
		.join("");
}

// Where a note's line is now, or null when it is gone. Changing a line's element type makes the
// editor delete the element and put a new one with the same text in its place, so a note whose
// element was deleted is still on its line when the nearest live neighbour of that element has
// exactly the note's quote. The web client does the same (`resolveAnchor`).
export function noteLineIndex(
	doc: Y.Doc,
	anchor: ReaderAnchor,
	quote: string,
): number | null {
	if (isAnchorLive(doc, anchor)) return elementIndexAt(doc, anchor);
	const id = anchor.item;
	if (!id || Y.getState(doc.store, id.client) <= id.clock) return null;
	const dead = Y.getItem(doc.store, Y.createID(id.client, id.clock));
	const content = doc.getXmlFragment("content");
	if (!(dead instanceof Y.Item) || !dead.deleted || dead.parent !== content)
		return null;
	for (const step of ["right", "left"] as const) {
		let n = dead[step];
		while (n?.deleted) n = n[step];
		const type = n?.content instanceof Y.ContentType ? n.content.type : null;
		if (n && type instanceof Y.XmlElement && xmlText(type) === quote)
			return content.toArray().indexOf(type);
	}
	return null;
}

// True while the element an anchor was made for is still in the document. A deleted element's
// anchor resolves to its neighbour, so the resolved element is checked against the anchor.
export function isAnchorLive(doc: Y.Doc, anchor: ReaderAnchor): boolean {
	const index = elementIndexAt(doc, anchor);
	if (index === null) return false;
	const current = anchorFor(doc, index);
	return (
		current.item?.client === anchor.item?.client &&
		current.item?.clock === anchor.item?.clock
	);
}
