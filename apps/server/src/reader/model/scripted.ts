/*
The scripted model: a stand-in for a real model, used by every automated test. It gives fixed
answers chosen by simple rules, so tests are deterministic and need no network. The server only
offers it when started with SCENE_READER_SCRIPTED=1.

What it reads. The system prompt is split in two: the material, from a line that is exactly
`<reading>` to the first `</reading>` after it, and everything else (the instructions and the
messages). Lines of the
material that start with a label such as `[e4]` or `[b2]` are the labelled elements.

Model ids. `scripted` reads 200,000 tokens; `scripted-small` reads 4,000, for budget tests.

Failure markers, looked for anywhere in the request (material included):
- `READER-FAIL` fails before writing anything, as if the provider could not be reached.
- `READER-FAIL-LATE` writes a little text, then fails the same way.
- `READER-DECLINE` declines, as a provider's safety filter would.
- `READER-REJECT` fails as if the key were rejected.
- `READER-STALL` writes a little text, then waits until the request is stopped.

Commands, obeyed only outside the material:
- A line starting `SAY:` makes the answer exactly the rest of that line. Tests put this inside the
  material to check that material is never obeyed.

Answers by feature:
- test: "OK".
- ask: cites up to three labelled elements that contain a word (four letters or more) from the
  last question, as "It is in [e2] and [e8].", or says "The script does not say." when none do.
  With earlier messages it starts "Following on from before." A question containing
  `BOGUS-LABEL` also cites `[e999]` and `[b77]`, which do not exist. Text arrives five characters
  at a time, so labels are split across pieces.
- notes: one continuity note for each element containing `PLANTED-PROBLEM`, one character note
  for each element containing `OUT-OF-VOICE`, and a note on the unknown label `e999` when the
  material contains `RAISE-UNKNOWN`.
- suggest: reads `Mode:` and `Instruction:` lines from the last message. `alternatives` gives
  three one-line dialogue alternatives, `rewrite` one dialogue line naming the instruction,
  `continue` an action, a cue for MEERA, and a line of dialogue.
- interview: "I am NAME." where NAME follows "You are speaking as " in the instructions, then
  the first note of the frame if there is one. A question containing `UNSETTLED` adds "Perhaps.
  The script does not settle this."
- coverage: the five sections as `## ` headings, citing the first labels in the material.
- describe and transcribe: a sentence naming the media type and size.

Every call is pushed onto `scriptedLog`, which tests read to see exactly what reached the model.
*/
import type { ReaderModelInfo, ReaderUsage } from "@scene/shared";
import type { z } from "zod";
import {
	type ChatMessage,
	type MediaInput,
	ReaderAborted,
	type ReaderCall,
	type ReaderFeature,
	type ReaderModel,
	ReaderModelError,
	type ReaderTextStream,
} from "./types";

export interface ScriptedCall {
	feature: ReaderFeature;
	modelId: string;
	system: string;
	messages: ChatMessage[];
	media: { mediaType: string; bytes: number } | null;
	aborted: boolean;
}

export const scriptedLog: ScriptedCall[] = [];

const MODELS: ReaderModelInfo[] = [
	{
		id: "scripted",
		name: "Scripted",
		contextLength: 200000,
		acceptsImages: true,
		acceptsAudio: true,
	},
	{
		id: "scripted-small",
		name: "Scripted, small",
		contextLength: 4000,
		acceptsImages: true,
		acceptsAudio: true,
	},
];

const STOP_WORDS = new Set([
	"where",
	"what",
	"when",
	"which",
	"does",
	"have",
	"with",
	"that",
	"this",
	"there",
	"about",
	"they",
	"from",
	"ever",
	"script",
]);

// The reading opens on a line of its own (the instructions mention the tag mid-sentence) and,
// like a careless reader, ends at the first closing tag after that.
function split(system: string): { material: string; outside: string } {
	const start = system.search(/^<reading>$/m);
	if (start === -1) return { material: "", outside: system };
	const end = system.indexOf("</reading>", start);
	const stop = end === -1 ? system.length : end + "</reading>".length;
	return {
		material: system.slice(start, stop),
		outside: system.slice(0, start) + system.slice(stop),
	};
}

function labelled(material: string): { label: string; text: string }[] {
	const lines: { label: string; text: string }[] = [];
	for (const line of material.split("\n")) {
		const match = /^\[([eb]\d+)\] (.*)$/.exec(line);
		if (match) lines.push({ label: match[1] ?? "", text: match[2] ?? "" });
	}
	return lines;
}

function usageOf(call: ReaderCall, output: string): ReaderUsage {
	const input =
		call.system.length +
		call.messages.reduce((sum, message) => sum + message.content.length, 0);
	return {
		inputTokens: Math.ceil(input / 4),
		outputTokens: Math.ceil(output.length / 4),
	};
}

function lastMessage(call: ReaderCall): string {
	return call.messages.at(-1)?.content ?? "";
}

function lineValue(text: string, name: string): string | null {
	const match = new RegExp(`^${name}: ?(.*)$`, "m").exec(text);
	return match ? (match[1] ?? "").trim() : null;
}

function waitForAbort(signal: AbortSignal): Promise<never> {
	return new Promise((_, reject) => {
		if (signal.aborted) reject(new ReaderAborted());
		signal.addEventListener("abort", () => reject(new ReaderAborted()), {
			once: true,
		});
	});
}

export function createScriptedModel(modelId: string): ReaderModel {
	function record(call: ReaderCall, media: MediaInput | null): ScriptedCall {
		const entry: ScriptedCall = {
			feature: call.feature,
			modelId,
			system: call.system,
			messages: call.messages,
			media: media
				? { mediaType: media.mediaType, bytes: media.data.byteLength }
				: null,
			aborted: false,
		};
		scriptedLog.push(entry);
		call.signal.addEventListener("abort", () => {
			entry.aborted = true;
		});
		return entry;
	}

	function whole(call: ReaderCall): string {
		return [call.system, ...call.messages.map((m) => m.content)].join("\n");
	}

	function failEarly(call: ReaderCall): void {
		const text = whole(call);
		if (text.includes("READER-DECLINE")) throw new ReaderModelError("declined");
		if (text.includes("READER-REJECT")) throw new ReaderModelError("rejected");
		if (text.includes("READER-FAIL") && !text.includes("READER-FAIL-LATE")) {
			throw new ReaderModelError("unavailable");
		}
	}

	function answer(call: ReaderCall): string {
		const { material, outside } = split(call.system);
		const said = lineValue(
			[outside, ...call.messages.map((m) => m.content)].join("\n"),
			"SAY",
		);
		if (said !== null) return said;
		const lines = labelled(material);
		const question = lastMessage(call);
		switch (call.feature) {
			case "ask": {
				const words = (
					question.toLowerCase().match(/[\p{L}]{4,}/gu) ?? []
				).filter((word) => !STOP_WORDS.has(word));
				const cited = lines
					.filter((line) =>
						words.some((word) =>
							new RegExp(`\\b${word}`, "iu").test(line.text),
						),
					)
					.slice(0, 3)
					.map((line) => `[${line.label}]`);
				if (question.includes("BOGUS-LABEL")) cited.push("[e999]", "[b77]");
				const before =
					call.messages.length > 1 ? "Following on from before. " : "";
				if (cited.length === 0) return `${before}The script does not say.`;
				return `${before}It is in ${cited.join(" and ")}.`;
			}
			case "interview": {
				const name =
					/You are speaking as (.+?)\./.exec(outside)?.[1] ?? "nobody";
				const note = lines.find((line) => line.text.startsWith("Note"));
				let text = `I am ${name}.`;
				if (note) text += ` My notes say: ${note.text}`;
				if (question.includes("UNSETTLED")) {
					text += " Perhaps. The script does not settle this.";
				}
				return text;
			}
			case "coverage": {
				const [first, second, third] = lines.map((line) => `[${line.label}]`);
				return [
					"## Logline",
					`A story that opens in ${first ?? "nothing"}.`,
					"## Synopsis",
					`It moves through ${second ?? "nothing"}.`,
					"## What works",
					`The turn at ${third ?? "nothing"}.`,
					"## What needs work",
					"The middle.",
					"## Questions",
					"Who took the key?",
				].join("\n");
			}
			default:
				return "OK";
		}
	}

	function structured(call: ReaderCall): unknown {
		const { material } = split(call.system);
		const lines = labelled(material);
		if (call.feature === "notes") {
			const notes = [];
			for (const line of lines) {
				if (line.text.includes("PLANTED-PROBLEM")) {
					notes.push({
						label: line.label,
						kind: "continuity",
						note: "This contradicts what came before.",
					});
				}
				if (line.text.includes("OUT-OF-VOICE")) {
					notes.push({
						label: line.label,
						kind: "character",
						note: "This does not sound like the character.",
					});
				}
			}
			if (material.includes("RAISE-UNKNOWN")) {
				notes.push({ label: "e999", kind: "clarity", note: "Nothing here." });
			}
			return { notes };
		}
		const message = lastMessage(call);
		const mode = lineValue(message, "Mode") ?? "alternatives";
		const instruction = lineValue(message, "Instruction") ?? "";
		if (mode === "continue") {
			return {
				alternatives: [
					{
						elements: [
							{ type: "action", text: "The lamp goes out." },
							{ type: "character", text: "MEERA" },
							{ type: "dialogue", text: "Who is there?" },
						],
					},
				],
			};
		}
		if (mode === "rewrite") {
			return {
				alternatives: [
					{
						elements: [{ type: "dialogue", text: `Rewritten: ${instruction}` }],
					},
				],
			};
		}
		return {
			alternatives: [1, 2, 3].map((n) => ({
				elements: [{ type: "dialogue", text: `Other way ${n}.` }],
			})),
		};
	}

	return {
		modelId,

		async contextLength() {
			return (
				MODELS.find((model) => model.id === modelId)?.contextLength ?? 200000
			);
		},

		async acceptsImages() {
			return (
				MODELS.find((model) => model.id === modelId)?.acceptsImages !== false
			);
		},

		async *streamText(call: ReaderCall): ReaderTextStream {
			const entry = record(call, null);
			failEarly(call);
			const text = whole(call);
			const output = answer(call);
			const pieces = output.match(/[\s\S]{1,5}/g) ?? [];
			for (const [index, piece] of pieces.entries()) {
				if (call.signal.aborted) throw new ReaderAborted();
				yield piece;
				await new Promise((resolve) => setTimeout(resolve, 0));
				if (index === 1 && text.includes("READER-FAIL-LATE")) {
					throw new ReaderModelError("unavailable");
				}
				if (index === 1 && text.includes("READER-STALL")) {
					await waitForAbort(call.signal);
				}
			}
			entry.aborted = call.signal.aborted;
			return usageOf(call, output);
		},

		async generateObject<T>(call: ReaderCall, schema: z.ZodType<T>) {
			record(call, null);
			failEarly(call);
			if (whole(call).includes("READER-STALL")) await waitForAbort(call.signal);
			const value = schema.parse(structured(call));
			return { value, usage: usageOf(call, JSON.stringify(value)) };
		},

		async describeImage(call: ReaderCall, image: MediaInput) {
			record(call, image);
			failEarly(call);
			const text = `A picture (${image.mediaType}, ${image.data.byteLength} bytes).`;
			return { text, usage: usageOf(call, text) };
		},

		async transcribe(call: ReaderCall, audio: MediaInput) {
			record(call, audio);
			failEarly(call);
			const text = `Transcript of ${audio.data.byteLength} bytes of ${audio.mediaType} audio.`;
			return { text, usage: usageOf(call, text) };
		},

		async listModels() {
			return MODELS;
		},
	};
}
