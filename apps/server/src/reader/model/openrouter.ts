import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import type { ReaderModelInfo } from "@scene/shared";
import { z } from "zod";
import { createSdkModel } from "./sdk";
import type { ReaderModel } from "./types";

export const OPENROUTER_URL = "https://openrouter.ai/api/v1";

const modelList = z.object({
	data: z.array(
		z.object({
			id: z.string(),
			name: z.string().optional(),
			context_length: z.number().nullable().optional(),
			architecture: z
				.object({ input_modalities: z.array(z.string()).optional() })
				.optional(),
		}),
	),
});

async function listModels(apiKey: string): Promise<ReaderModelInfo[]> {
	const response = await fetch(`${OPENROUTER_URL}/models`, {
		headers: { authorization: `Bearer ${apiKey}` },
	});
	if (!response.ok) throw new Error(`model list failed: ${response.status}`);
	const { data } = modelList.parse(await response.json());
	return data.map((model) => {
		const inputs = model.architecture?.input_modalities ?? [];
		return {
			id: model.id,
			name: model.name ?? model.id,
			contextLength: model.context_length ?? null,
			acceptsImages: inputs.includes("image"),
			acceptsAudio: inputs.includes("audio"),
		};
	});
}

// Every request asks OpenRouter to route only to providers that do not store or train on
// prompts (`data_collection: "deny"`). Anthropic models cache a prompt only when asked; other
// providers cache a repeated prefix on their own.
export function createOpenRouterModel(
	apiKey: string,
	modelId: string,
): ReaderModel {
	const provider = createOpenRouter({
		apiKey,
		baseURL: OPENROUTER_URL,
		compatibility: "strict",
	});
	return createSdkModel({
		modelId,
		cacheKey: "openrouter",
		listModels: () => listModels(apiKey),
		languageModel: (id) =>
			provider.chat(id, {
				provider: { data_collection: "deny" },
				...(id.startsWith("anthropic/")
					? { cache_control: { type: "ephemeral" as const } }
					: {}),
			}),
	});
}
