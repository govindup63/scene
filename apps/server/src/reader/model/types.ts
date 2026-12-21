import type { ReaderModelInfo, ReaderUsage } from "@scene/shared";
import type { z } from "zod";

export type ReaderFeature =
	| "test"
	| "ask"
	| "notes"
	| "suggest"
	| "interview"
	| "coverage"
	| "describe"
	| "transcribe";

export interface ChatMessage {
	role: "user" | "assistant";
	content: string;
}

// `system` holds the stable part of the prompt (instructions, then the reading); `messages` hold
// the part that changes from request to request. `feature` is for the scripted model and usage.
export interface ReaderCall {
	feature: ReaderFeature;
	system: string;
	messages: ChatMessage[];
	signal: AbortSignal;
}

export interface MediaInput {
	data: Uint8Array;
	mediaType: string;
}

// A stream of text pieces whose return value is the request's usage.
export type ReaderTextStream = AsyncGenerator<string, ReaderUsage>;

export interface ReaderModel {
	readonly modelId: string;
	contextLength(): Promise<number>;
	// False only when the provider's model list says the model takes no images.
	acceptsImages(): Promise<boolean>;
	streamText(call: ReaderCall): ReaderTextStream;
	generateObject<T>(
		call: ReaderCall,
		schema: z.ZodType<T>,
	): Promise<{ value: T; usage: ReaderUsage }>;
	describeImage(
		call: ReaderCall,
		image: MediaInput,
	): Promise<{ text: string; usage: ReaderUsage }>;
	transcribe(
		call: ReaderCall,
		audio: MediaInput,
		modelId: string,
	): Promise<{ text: string; usage: ReaderUsage }>;
	listModels(): Promise<ReaderModelInfo[]>;
}

export type FailureReason = "unavailable" | "declined" | "rejected";

// Messages are written for the writer. They never carry provider output, which could echo the key.
const MESSAGES: Record<FailureReason, string> = {
	unavailable:
		"The Reader could not reach the model. Your script is unaffected.",
	declined: "The Reader declined to answer that.",
	rejected:
		"The connection to the model failed. An admin can fix it in settings.",
};

export class ReaderModelError extends Error {
	constructor(readonly reason: FailureReason) {
		super(MESSAGES[reason]);
	}

	get code(): "reader_unavailable" | "reader_declined" {
		return this.reason === "declined"
			? "reader_declined"
			: "reader_unavailable";
	}
}

export class ReaderAborted extends Error {
	constructor() {
		super("The request was stopped");
	}
}

export const FALLBACK_CONTEXT_LENGTH = 32000;
