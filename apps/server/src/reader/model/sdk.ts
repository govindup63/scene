import type { ReaderModelInfo, ReaderUsage } from "@scene/shared";
import {
	generateText,
	type LanguageModel,
	type ModelMessage,
	Output,
	streamText,
} from "ai";
import type { z } from "zod";
import {
	type ChatMessage,
	FALLBACK_CONTEXT_LENGTH,
	type MediaInput,
	ReaderAborted,
	type ReaderCall,
	type ReaderModel,
	ReaderModelError,
	type ReaderTextStream,
} from "./types";

// The status code of a provider error, looking through the AI SDK's retry and cause wrappers.
function statusOf(error: unknown): number | null {
	for (
		let e = error, depth = 0;
		e && typeof e === "object" && depth < 5;
		depth++
	) {
		const value = e as {
			statusCode?: unknown;
			lastError?: unknown;
			cause?: unknown;
		};
		if (typeof value.statusCode === "number") return value.statusCode;
		e = value.lastError ?? value.cause;
	}
	return null;
}

// Only the error's name and status are logged: provider errors can carry request headers.
function failure(error: unknown, signal: AbortSignal): Error {
	if (signal.aborted) return new ReaderAborted();
	if (error instanceof ReaderModelError || error instanceof ReaderAborted) {
		return error;
	}
	const status = statusOf(error);
	const name = error instanceof Error ? error.name : typeof error;
	console.error(`Reader request failed: ${name}${status ? ` ${status}` : ""}`);
	if (status === 401 || status === 402) return new ReaderModelError("rejected");
	if (status === 403) return new ReaderModelError("declined");
	return new ReaderModelError("unavailable");
}

function usageOf(usage: {
	inputTokens: number | undefined;
	outputTokens: number | undefined;
}): ReaderUsage {
	return {
		inputTokens: usage.inputTokens ?? 0,
		outputTokens: usage.outputTokens ?? 0,
	};
}

function withMedia(messages: ChatMessage[], media: MediaInput): ModelMessage[] {
	const last = messages.at(-1);
	const earlier: ModelMessage[] = messages.slice(0, -1);
	const part = media.mediaType.startsWith("image/")
		? { type: "image" as const, image: media.data, mediaType: media.mediaType }
		: { type: "file" as const, data: media.data, mediaType: media.mediaType };
	return [
		...earlier,
		{
			role: "user",
			content: [{ type: "text", text: last?.content ?? "" }, part],
		},
	];
}

export interface SdkModelOptions {
	modelId: string;
	languageModel: (modelId: string) => LanguageModel;
	listModels: () => Promise<ReaderModelInfo[]>;
	// Identifies the connection, so a cached context length is never reused for another one.
	cacheKey: string;
}

const modelInfos = new Map<
	string,
	{ value: ReaderModelInfo | null; until: number }
>();
const MODEL_INFO_CACHE_MS = 60 * 60 * 1000;

export function createSdkModel(options: SdkModelOptions): ReaderModel {
	const model = options.languageModel(options.modelId);

	async function generate(
		call: ReaderCall,
		messages: ModelMessage[],
		modelOverride?: LanguageModel,
	) {
		try {
			const result = await generateText({
				model: modelOverride ?? model,
				instructions: call.system,
				messages,
				abortSignal: call.signal,
				maxRetries: 1,
			});
			if (result.finishReason === "content-filter") {
				throw new ReaderModelError("declined");
			}
			return { text: result.text, usage: usageOf(result.usage) };
		} catch (error) {
			throw failure(error, call.signal);
		}
	}

	// The provider's entry for this model, cached for an hour. Undefined when the list could not
	// be fetched, which is not cached, so the next request asks again.
	async function info(): Promise<ReaderModelInfo | null | undefined> {
		const key = `${options.cacheKey}|${options.modelId}`;
		const cached = modelInfos.get(key);
		if (cached && cached.until > Date.now()) return cached.value;
		try {
			const value =
				(await options.listModels()).find(
					(entry) => entry.id === options.modelId,
				) ?? null;
			modelInfos.set(key, { value, until: Date.now() + MODEL_INFO_CACHE_MS });
			return value;
		} catch {
			return undefined;
		}
	}

	return {
		modelId: options.modelId,

		// An unknown length falls back to a conservative one; the reading says what it left out.
		async contextLength() {
			return (await info())?.contextLength ?? FALLBACK_CONTEXT_LENGTH;
		},

		async acceptsImages() {
			return (await info())?.acceptsImages !== false;
		},

		async *streamText(call: ReaderCall): ReaderTextStream {
			const result = streamText({
				model,
				instructions: call.system,
				messages: call.messages,
				abortSignal: call.signal,
				maxRetries: 1,
				onError: () => {},
			});
			let usage: ReaderUsage = { inputTokens: 0, outputTokens: 0 };
			try {
				for await (const part of result.stream) {
					if (part.type === "text-delta") yield part.text;
					else if (part.type === "error") throw part.error;
					else if (part.type === "abort") throw new ReaderAborted();
					else if (part.type === "finish") {
						if (part.finishReason === "content-filter") {
							throw new ReaderModelError("declined");
						}
						usage = usageOf(part.totalUsage);
					}
				}
			} catch (error) {
				throw failure(error, call.signal);
			}
			return usage;
		},

		async generateObject<T>(call: ReaderCall, schema: z.ZodType<T>) {
			try {
				const result = await generateText({
					model,
					instructions: call.system,
					messages: call.messages,
					abortSignal: call.signal,
					maxRetries: 1,
					output: Output.object({ schema }),
				});
				if (result.finishReason === "content-filter") {
					throw new ReaderModelError("declined");
				}
				return { value: result.output as T, usage: usageOf(result.usage) };
			} catch (error) {
				throw failure(error, call.signal);
			}
		},

		describeImage(call: ReaderCall, image: MediaInput) {
			return generate(call, withMedia(call.messages, image));
		},

		transcribe(call: ReaderCall, audio: MediaInput, modelId: string) {
			return generate(
				call,
				withMedia(call.messages, audio),
				options.languageModel(modelId),
			);
		},

		listModels: options.listModels,
	};
}
