import type { InterviewRequest } from "@scene/shared";
import { and, eq } from "drizzle-orm";
import type { AppDeps } from "../app";
import { characters } from "../db/schema";
import { notFound } from "../errors";
import { budgetFor, loadMaterial } from "./material";
import type { ChatMessage } from "./model/types";
import { interviewSystem } from "./prompts/interview";
import {
	asMaterial,
	boardItems,
	estimateTokens,
	linesOf,
	READING_CLOSE,
	READING_OPEN,
	renderLine,
	scriptElements,
	scriptLines,
} from "./reading";
import { createRefParser } from "./references";
import type { ReaderRequest } from "./request";
import { recordUsage } from "./settings";
import { drain, type Send } from "./stream";

// What can be read about a character: the items in their frame that carry text, and their lines.
const HAS_TEXT = new Set(["text", "link"]);

export async function prepareInterview(
	deps: AppDeps,
	request: ReaderRequest,
	input: InterviewRequest,
) {
	const [character] = await deps.db
		.select({ id: characters.id, name: characters.name })
		.from(characters)
		.where(
			and(
				eq(characters.id, input.characterId),
				eq(characters.projectId, request.projectId),
			),
		);
	if (!character) throw notFound();
	const material = await loadMaterial(deps, request.projectId);
	const notes = boardItems(material.boards, material.characters).filter(
		(entry) =>
			entry.characterId === character.id &&
			(HAS_TEXT.has(entry.type) || entry.isDescribedImage),
	);
	const spoken = linesOf(
		scriptLines(scriptElements(material.script)),
		character.name,
	);
	const messages: ChatMessage[] = input.messages.map((message) => ({
		role: message.role === "character" ? "assistant" : "user",
		content: message.content,
	}));

	// Notes first; then as many of the character's lines as fit, the latest kept first.
	const name = asMaterial(character.name);
	let budget = await budgetFor(
		request.model,
		interviewSystem(name, "") + messages.map((m) => m.content).join("\n"),
	);
	const parts = [READING_OPEN, `Notes pinned to ${name}'s frame:`];
	for (const note of notes) {
		const line = `[${note.label}] ${note.text}`;
		budget -= estimateTokens(line) + 1;
		parts.push(line);
	}
	const kept: string[] = [];
	for (const line of [...spoken].reverse()) {
		const text = renderLine(line);
		if (estimateTokens(text) + 1 > budget) break;
		budget -= estimateTokens(text) + 1;
		kept.unshift(text);
	}
	parts.push(`Lines ${name} has spoken, in order:`, ...kept, READING_CLOSE);
	const reading = parts.join("\n");

	return async (send: Send, signal: AbortSignal) => {
		if (notes.length === 0 && spoken.length === 0) {
			send({
				type: "error",
				code: "reader_nothing_to_read",
				message: `There is nothing to build ${character.name} from yet: no notes in their frame and no lines.`,
			});
			return;
		}
		send({ type: "built", notes: notes.length, lines: spoken.length });
		// Labels help the model keep track of its sources; they do not belong in speech.
		const parser = createRefParser(() => null);
		const emit = (pieces: ReturnType<typeof parser.push>) => {
			for (const piece of pieces) send(piece);
		};
		const usage = await drain(
			request.model.streamText({
				feature: "interview",
				system: interviewSystem(name, reading),
				messages,
				signal,
			}),
			(text) => emit(parser.push(text)),
		);
		emit(parser.end());
		await recordUsage(deps.db, {
			...request.usageEntry,
			feature: "interview",
			usage,
		});
		send({ type: "done", usage });
	};
}
