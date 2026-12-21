import type { AskRequest } from "@scene/shared";
import type { AppDeps } from "../app";
import { budgetFor, loadMaterial } from "./material";
import type { ChatMessage } from "./model/types";
import { askSystem } from "./prompts/ask";
import { buildReading, elementIndexAt, scriptElements } from "./reading";
import { createRefParser, type Piece, refResolver } from "./references";
import type { ReaderRequest } from "./request";
import { recordUsage } from "./settings";
import { drain, type Send } from "./stream";

export async function prepareAsk(
	deps: AppDeps,
	request: ReaderRequest,
	input: AskRequest,
) {
	const material = await loadMaterial(deps, request.projectId);
	const messages: ChatMessage[] = input.messages.map((message) => ({
		role: message.role === "reader" ? "assistant" : "user",
		content: message.content,
	}));
	const reading = buildReading({
		title: material.title,
		format: material.format,
		elements: scriptElements(material.script),
		boards: material.boards,
		characters: material.characters,
		focus: input.at ? elementIndexAt(material.script, input.at.anchor) : null,
		budgetTokens: await budgetFor(
			request.model,
			askSystem("") + messages.map((m) => m.content).join("\n"),
		),
		includeBoards: true,
	});

	return async (send: Send, signal: AbortSignal) => {
		send({ type: "read", ...reading.summary });
		const parser = createRefParser(refResolver(reading, material.script));
		const emit = (pieces: Piece[]) => {
			for (const piece of pieces) send(piece);
		};
		const usage = await drain(
			request.model.streamText({
				feature: "ask",
				system: askSystem(reading.text),
				messages,
				signal,
			}),
			(text) => emit(parser.push(text)),
		);
		emit(parser.end());
		await recordUsage(deps.db, {
			...request.usageEntry,
			feature: "ask",
			usage,
		});
		send({ type: "done", usage });
	};
}
