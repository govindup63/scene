import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { ReaderModelInfo } from "@scene/shared";
import { z } from "zod";
import { createSdkModel } from "./sdk";
import type { ReaderModel } from "./types";

// Servers differ in what they report: vLLM gives `max_model_len`, some give `context_length`,
// Ollama gives neither.
const modelList = z.object({
	data: z.array(
		z.object({
			id: z.string(),
			context_length: z.number().nullable().optional(),
			max_model_len: z.number().nullable().optional(),
		}),
	),
});

async function listModels(
	baseUrl: string,
	apiKey: string | null,
): Promise<ReaderModelInfo[]> {
	const response = await fetch(`${baseUrl.replace(/\/+$/, "")}/models`, {
		headers: apiKey ? { authorization: `Bearer ${apiKey}` } : {},
	});
	if (!response.ok) throw new Error(`model list failed: ${response.status}`);
	const { data } = modelList.parse(await response.json());
	return data.map((model) => ({
		id: model.id,
		name: model.id,
		contextLength: model.max_model_len ?? model.context_length ?? null,
		acceptsImages: false,
		acceptsAudio: false,
	}));
}

export function createOpenAiCompatibleModel(
	baseUrl: string,
	apiKey: string | null,
	modelId: string,
): ReaderModel {
	const provider = createOpenAICompatible({
		name: "local",
		baseURL: baseUrl,
		apiKey: apiKey ?? undefined,
		includeUsage: true,
	});
	return createSdkModel({
		modelId,
		cacheKey: `openai_compatible|${baseUrl}`,
		listModels: () => listModels(baseUrl, apiKey),
		languageModel: (id) => provider.chatModel(id),
	});
}
