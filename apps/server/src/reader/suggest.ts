import {
	SCRIPT_ELEMENT_TYPES,
	type ScriptElementData,
	type SuggestRequest,
} from "@scene/shared";
import { z } from "zod";
import type { AppDeps } from "../app";
import { invalid } from "../errors";
import { budgetFor, loadMaterial } from "./material";
import { suggestSystem, suggestTask } from "./prompts/suggest";
import {
	asMaterial,
	buildReading,
	elementIndexAt,
	renderLine,
	scriptElements,
	scriptLines,
	textOffsetAt,
} from "./reading";
import type { ReaderRequest } from "./request";
import { recordUsage } from "./settings";
import type { Send } from "./stream";

const modelSuggestions = z.object({
	alternatives: z
		.array(
			z.object({
				elements: z
					.array(
						z.object({ type: z.enum(SCRIPT_ELEMENT_TYPES), text: z.string() }),
					)
					.min(1),
			}),
		)
		.min(1),
});

export async function prepareSuggest(
	deps: AppDeps,
	request: ReaderRequest,
	input: SuggestRequest,
) {
	const material = await loadMaterial(deps, request.projectId);
	const elements = scriptElements(material.script);
	let from = elementIndexAt(material.script, input.from.anchor);
	let to = elementIndexAt(material.script, input.to.anchor);
	if (from === null || to === null || elements.length === 0) {
		throw invalid("The text this was for has changed");
	}
	if (from > to) [from, to] = [to, from];
	const lines = scriptLines(elements);
	let selected: string | null = null;
	if (from === to && input.mode !== "continue") {
		const start = textOffsetAt(material.script, input.from.anchor);
		const end = textOffsetAt(material.script, input.to.anchor);
		const text = lines[from]?.text ?? "";
		if (start !== null && end !== null && start !== end) {
			const piece = text.slice(Math.min(start, end), Math.max(start, end));
			if (piece !== text) selected = asMaterial(piece);
		}
	}
	const count = input.mode === "alternatives" ? 3 : 1;
	const task = suggestTask({
		mode: input.mode,
		instruction: input.instruction ?? null,
		passage: lines
			.slice(from, to + 1)
			.map(renderLine)
			.join("\n"),
		selected,
		count,
	});
	const reading = buildReading({
		title: material.title,
		format: material.format,
		elements,
		boards: material.boards,
		characters: material.characters,
		focus: from,
		budgetTokens: await budgetFor(request.model, suggestSystem("") + task),
		includeBoards: true,
	});

	return async (send: Send, signal: AbortSignal) => {
		send({ type: "read", ...reading.summary });
		const { value, usage } = await request.model.generateObject(
			{
				feature: "suggest",
				system: suggestSystem(reading.text),
				messages: [{ role: "user", content: task }],
				signal,
			},
			modelSuggestions,
		);
		await recordUsage(deps.db, {
			...request.usageEntry,
			feature: "suggest",
			usage,
		});
		value.alternatives.slice(0, count).forEach((alternative, index) => {
			const elements: ScriptElementData[] = alternative.elements.map(
				(element) => ({
					type: element.type,
					content: element.text ? [{ text: element.text }] : [],
				}),
			);
			send({ type: "suggestion", index, elements });
		});
		send({ type: "done", usage });
	};
}
