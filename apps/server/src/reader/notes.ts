import { randomUUID } from "node:crypto";
import { sceneAt } from "@scene/script";
import {
	NOTE_KINDS,
	type NotesRequest,
	type NotesResponse,
	READER_NOTES_MAP,
	type ReaderAnchor,
	scriptDocName,
} from "@scene/shared";
import * as Y from "yjs";
import { z } from "zod";
import type { AppDeps } from "../app";
import { invalid } from "../errors";
import { budgetFor, loadMaterial } from "./material";
import { notesSystem, notesTask } from "./prompts/notes";
import {
	anchorFor,
	asMaterial,
	buildReading,
	elementIndexAt,
	lineHash,
	noteLineIndex,
	type ScriptLine,
	scriptElements,
} from "./reading";
import type { ReaderRequest } from "./request";
import { recordUsage } from "./settings";

const modelNotes = z.object({
	notes: z.array(
		z.object({
			label: z.string(),
			kind: z.enum(NOTE_KINDS),
			note: z.string().min(1),
		}),
	),
});

const KIND_NAMES: Record<(typeof NOTE_KINDS)[number], string> = {
	continuity: "continuity",
	character: "character",
	setup_payoff: "setup and payoff",
	clarity: "clarity",
};

export async function readForNotes(
	deps: AppDeps,
	request: ReaderRequest,
	input: NotesRequest,
	signal: AbortSignal,
): Promise<NotesResponse> {
	const material = await loadMaterial(deps, request.projectId);
	const elements = scriptElements(material.script);
	const focus = input.at
		? elementIndexAt(material.script, input.at.anchor)
		: null;
	if (input.scope === "scene" && focus === null) {
		throw invalid("Put the cursor in a scene to read it");
	}
	const range =
		input.scope === "scene"
			? sceneAt(elements, focus ?? 0)
			: { start: 0, end: elements.length };

	const existingMap = material.script.getMap<Y.Map<unknown>>(READER_NOTES_MAP);
	const scoped = (line: ScriptLine) =>
		line.index >= range.start && line.index < range.end;
	const fixed = notesSystem("");
	const reading = buildReading({
		title: material.title,
		format: material.format,
		elements,
		boards: material.boards,
		characters: material.characters,
		focus: focus ?? 0,
		// The task message is written after the reading; 600 tokens covers it and the existing notes.
		budgetTokens: (await budgetFor(request.model, fixed)) - 600,
		includeBoards: true,
	});
	const inScope = [...reading.labels.values()].flatMap((target) =>
		target.kind === "script" && scoped(target.line) ? [target.line] : [],
	);
	if (inScope.length === 0) return { created: 0, read: reading.summary };

	const existing: string[] = [];
	for (const note of existingMap.values()) {
		const index = noteLineIndex(
			material.script,
			note.get("anchor") as ReaderAnchor,
			String(note.get("quote")),
		);
		if (index === null || index < range.start || index >= range.end) continue;
		const kind = note.get("kind") as (typeof NOTE_KINDS)[number];
		existing.push(
			`- On [e${index + 1}], a ${KIND_NAMES[kind] ?? kind} note: ${asMaterial(String(note.get("text")))}`,
		);
	}

	const { value, usage } = await request.model.generateObject(
		{
			feature: "notes",
			system: notesSystem(reading.text),
			messages: [
				{
					role: "user",
					content: notesTask({
						scope: input.scope === "scene" ? "this scene" : "the whole script",
						labels: inScope.map((line) => line.label),
						existing,
					}),
				},
			],
			signal,
		},
		modelNotes,
	);
	await recordUsage(deps.db, {
		...request.usageEntry,
		feature: "notes",
		usage,
	});

	const candidates: {
		line: ScriptLine;
		kind: (typeof NOTE_KINDS)[number];
		text: string;
	}[] = [];
	for (const note of value.notes) {
		const target = reading.labels.get(
			note.label.replace(/[[\]\s]/g, "").toLowerCase(),
		);
		if (target?.kind !== "script" || !scoped(target.line)) continue;
		if (candidates.some((c) => c.line === target.line && c.kind === note.kind))
			continue;
		candidates.push({
			line: target.line,
			kind: note.kind,
			text: note.note.trim(),
		});
	}

	// Written in one transaction on the live document, so two overlapping requests cannot both add
	// the same note: a note is skipped when one of its kind exists for the same line text, open or
	// set aside.
	let created = 0;
	const connection = await deps.realtime.hocuspocus.openDirectConnection(
		scriptDocName(request.projectId),
	);
	try {
		await connection.transact((doc) => {
			const map = doc.getMap<Y.Map<unknown>>(READER_NOTES_MAP);
			const taken = [...map.values()].map(
				(note) => `${note.get("kind")}|${note.get("lineHash")}`,
			);
			for (const candidate of candidates) {
				const hash = lineHash(candidate.line.text);
				if (taken.includes(`${candidate.kind}|${hash}`)) continue;
				taken.push(`${candidate.kind}|${hash}`);
				const id = randomUUID();
				const note = new Y.Map<unknown>();
				for (const [key, field] of Object.entries({
					id,
					kind: candidate.kind,
					text: candidate.text,
					quote: candidate.line.text,
					anchor: anchorFor(material.script, candidate.line.index),
					lineHash: hash,
					status: "open",
					askedBy: request.user,
					createdAt: new Date().toISOString(),
				})) {
					note.set(key, field);
				}
				map.set(id, note);
				created++;
			}
		});
	} finally {
		await connection.disconnect();
	}
	return { created, read: reading.summary };
}
