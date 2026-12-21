import { z } from "zod";

// Everything in specs/003-the-reader/contracts/reader.md, as schemas and types.

// Errors

export const READER_ERROR_CODES = [
	"reader_not_connected",
	"reader_off",
	"reader_limit",
	"reader_unavailable",
	"reader_declined",
	"reader_nothing_to_read",
] as const;
export type ReaderErrorCode = (typeof READER_ERROR_CODES)[number];

// Instance connection

export const READER_KINDS = [
	"openrouter",
	"openai_compatible",
	"scripted",
] as const;
export const readerKind = z.enum(READER_KINDS);
export type ReaderKind = z.infer<typeof readerKind>;

export const readerInstanceState = z.object({
	connected: z.boolean(),
	providerLabel: z.string().nullable(),
	model: z.string().nullable(),
	transcription: z.boolean(),
	// False only when the connected model is known not to read images, so Describe is not offered.
	images: z.boolean(),
});
export type ReaderInstanceState = z.infer<typeof readerInstanceState>;

export const readerTestResult = z.object({
	at: z.string(),
	ok: z.boolean(),
	message: z.string(),
});
export type ReaderTestResult = z.infer<typeof readerTestResult>;

export const adminReaderSettings = z.object({
	kind: readerKind.nullable(),
	baseUrl: z.string().nullable(),
	model: z.string().nullable(),
	keyLast4: z.string().nullable(),
	transcriptionModel: z.string().nullable(),
	monthlyTokenLimit: z.number().int().nullable(),
	lastTest: readerTestResult.nullable(),
	// The server runs with SCENE_READER_SCRIPTED=1, so the scripted kind may be chosen.
	scriptedAllowed: z.boolean(),
	// A key is saved but cannot be decrypted, because AUTH_SECRET has changed since it was saved.
	keyUnreadable: z.boolean(),
});
export type AdminReaderSettings = z.infer<typeof adminReaderSettings>;

// `apiKey` left out keeps the saved key. `kind: null` disconnects and deletes the key.
// `transcriptionModel` and `monthlyTokenLimit` take null to clear them.
export const updateReaderSettingsRequest = z.object({
	kind: readerKind.nullable(),
	baseUrl: z
		.url({ protocol: /^https?$/ })
		.max(500)
		.optional(),
	apiKey: z.string().trim().min(1).max(500).optional(),
	model: z.string().trim().min(1).max(200).optional(),
	transcriptionModel: z.string().trim().min(1).max(200).nullable().optional(),
	monthlyTokenLimit: z.number().int().positive().nullable().optional(),
});
export type UpdateReaderSettingsRequest = z.infer<
	typeof updateReaderSettingsRequest
>;

export const readerConnectionTest = z.object({
	ok: z.boolean(),
	message: z.string(),
});
export type ReaderConnectionTest = z.infer<typeof readerConnectionTest>;

export const readerModelInfo = z.object({
	id: z.string(),
	name: z.string(),
	contextLength: z.number().int().nullable(),
	// Null when the server does not say, as OpenAI-compatible servers do not.
	acceptsImages: z.boolean().nullable(),
	acceptsAudio: z.boolean(),
});
export type ReaderModelInfo = z.infer<typeof readerModelInfo>;

export const readerModelsResponse = z.object({
	models: z.array(readerModelInfo),
});
export type ReaderModelsResponse = z.infer<typeof readerModelsResponse>;

export const readerUsageMonth = z.object({
	month: z.string(),
	inputTokens: z.number().int(),
	outputTokens: z.number().int(),
	requests: z.number().int(),
});
export type ReaderUsageMonth = z.infer<typeof readerUsageMonth>;

export const readerUsageResponse = z.object({
	months: z.array(readerUsageMonth),
});
export type ReaderUsageResponse = z.infer<typeof readerUsageResponse>;

// Project switch

// `canUse` is true when a model is connected, the switch is on, and the caller is an editor or
// owner. `providerLabel`, `model`, and `destination` are null when no model is connected.
export const projectReaderState = z.object({
	connected: z.boolean(),
	enabled: z.boolean(),
	canUse: z.boolean(),
	providerLabel: z.string().nullable(),
	model: z.string().nullable(),
	destination: z.string().nullable(),
	transcription: z.boolean(),
	images: z.boolean(),
	enabledBy: z.object({ name: z.string() }).nullable(),
});
export type ProjectReaderState = z.infer<typeof projectReaderState>;

export const updateProjectReaderRequest = z.object({ enabled: z.boolean() });
export type UpdateProjectReaderRequest = z.infer<
	typeof updateProjectReaderRequest
>;

// Positions and references

const yId = z.object({ client: z.number().int(), clock: z.number().int() });

// A Yjs relative position as `Y.relativePositionToJSON` writes it. Read it back with
// `Y.createRelativePositionFromJSON`.
export const readerAnchor = z.object({
	type: yId.optional(),
	tname: z.string().optional(),
	item: yId.optional(),
	assoc: z.number().int().optional(),
});
export type ReaderAnchor = z.infer<typeof readerAnchor>;

export const readerAt = z.object({ anchor: readerAnchor });
export type ReaderAt = z.infer<typeof readerAt>;

export const scriptReaderRef = z.object({
	kind: z.literal("script"),
	anchor: readerAnchor,
	sceneNumber: z.number().int().nullable(),
	label: z.string(),
	// The line's text when the reference was made, so it is still found after the writer changes
	// the line's element type. Absent in references made before it was added.
	quote: z.string().optional(),
});
export const boardReaderRef = z.object({
	kind: z.literal("board"),
	boardId: z.string(),
	itemId: z.string(),
	label: z.string(),
});
export const readerRef = z.discriminatedUnion("kind", [
	scriptReaderRef,
	boardReaderRef,
]);
export type ScriptReaderRef = z.infer<typeof scriptReaderRef>;
export type BoardReaderRef = z.infer<typeof boardReaderRef>;
export type ReaderRef = z.infer<typeof readerRef>;

// Script elements, as `@scene/script` `ScriptElement`

export const SCRIPT_ELEMENT_TYPES = [
	"scene_heading",
	"action",
	"character",
	"dialogue",
	"parenthetical",
	"transition",
	"shot",
] as const;

export const scriptTextRun = z.object({
	text: z.string(),
	bold: z.literal(true).optional(),
	italic: z.literal(true).optional(),
	underline: z.literal(true).optional(),
});
export const scriptElement = z.object({
	type: z.enum(SCRIPT_ELEMENT_TYPES),
	content: z.array(scriptTextRun),
});
export type ScriptElementData = z.infer<typeof scriptElement>;

// Stream events

export const readSummary = z.object({
	pages: z.number().int(),
	scenes: z.number().int(),
	boards: z.number().int(),
	images: z.number().int(),
	transcripts: z.number().int(),
	left_out: z.string().nullable(),
});
export type ReadSummary = z.infer<typeof readSummary>;

export const readerUsage = z.object({
	inputTokens: z.number().int(),
	outputTokens: z.number().int(),
});
export type ReaderUsage = z.infer<typeof readerUsage>;

export const COVERAGE_SECTIONS = [
	"logline",
	"synopsis",
	"works",
	"needs_work",
	"questions",
] as const;
export const coverageSection = z.enum(COVERAGE_SECTIONS);
export type CoverageSection = z.infer<typeof coverageSection>;

export const readEvent = readSummary.extend({ type: z.literal("read") });
export const textEvent = z.object({
	type: z.literal("text"),
	delta: z.string(),
});
export const refEvent = z.object({ type: z.literal("ref"), ref: readerRef });
export const doneEvent = z.object({
	type: z.literal("done"),
	usage: readerUsage,
});
export const errorEvent = z.object({
	type: z.literal("error"),
	code: z.string(),
	message: z.string(),
});
export const suggestionEvent = z.object({
	type: z.literal("suggestion"),
	index: z.number().int(),
	elements: z.array(scriptElement),
});
export const builtEvent = z.object({
	type: z.literal("built"),
	notes: z.number().int(),
	lines: z.number().int(),
});
export const sectionEvent = z.object({
	type: z.literal("section"),
	name: coverageSection,
});

export const readerEvent = z.discriminatedUnion("type", [
	readEvent,
	textEvent,
	refEvent,
	doneEvent,
	errorEvent,
	suggestionEvent,
	builtEvent,
	sectionEvent,
]);
export type ReadEvent = z.infer<typeof readEvent>;
export type TextEvent = z.infer<typeof textEvent>;
export type RefEvent = z.infer<typeof refEvent>;
export type DoneEvent = z.infer<typeof doneEvent>;
export type ErrorEvent = z.infer<typeof errorEvent>;
export type SuggestionEvent = z.infer<typeof suggestionEvent>;
export type BuiltEvent = z.infer<typeof builtEvent>;
export type SectionEvent = z.infer<typeof sectionEvent>;
export type ReaderEvent = z.infer<typeof readerEvent>;

// Requests and responses

const messageContent = z.string().trim().min(1).max(20000);

function endsWithQuestion(messages: { role: string }[]): boolean {
	return messages.at(-1)?.role === "user";
}

export const askMessage = z.object({
	role: z.enum(["user", "reader"]),
	content: messageContent,
});
export type AskMessage = z.infer<typeof askMessage>;

export const askRequest = z.object({
	messages: z
		.array(askMessage)
		.min(1)
		.max(100)
		.refine(endsWithQuestion, "The last message must be the writer's"),
	at: readerAt.optional(),
});
export type AskRequest = z.infer<typeof askRequest>;

export const SUGGEST_MODES = ["alternatives", "rewrite", "continue"] as const;
export const suggestMode = z.enum(SUGGEST_MODES);
export type SuggestMode = z.infer<typeof suggestMode>;

export const suggestRequest = z.object({
	mode: suggestMode,
	instruction: z.string().trim().min(1).max(1000).optional(),
	from: readerAt,
	to: readerAt,
});
export type SuggestRequest = z.infer<typeof suggestRequest>;

export const interviewMessage = z.object({
	role: z.enum(["user", "character"]),
	content: messageContent,
});
export type InterviewMessage = z.infer<typeof interviewMessage>;

export const interviewRequest = z.object({
	characterId: z.string().min(1),
	messages: z
		.array(interviewMessage)
		.min(1)
		.max(100)
		.refine(endsWithQuestion, "The last message must be the writer's"),
});
export type InterviewRequest = z.infer<typeof interviewRequest>;

export const notesRequest = z.object({
	scope: z.enum(["scene", "script"]),
	at: readerAt.optional(),
});
export type NotesRequest = z.infer<typeof notesRequest>;

// `created` is how many notes were added to the script document.
export const notesResponse = z.object({
	created: z.number().int(),
	read: readSummary,
});
export type NotesResponse = z.infer<typeof notesResponse>;

export const boardItemRequest = z.object({
	boardId: z.string().min(1),
	itemId: z.string().min(1),
});
export const describeRequest = boardItemRequest;
export type DescribeRequest = z.infer<typeof describeRequest>;
export const transcribeRequest = boardItemRequest;
export type TranscribeRequest = z.infer<typeof transcribeRequest>;

export const describeResponse = z.object({ description: z.string() });
export type DescribeResponse = z.infer<typeof describeResponse>;

export const transcribeResponse = z.object({ transcriptItemId: z.string() });
export type TranscribeResponse = z.infer<typeof transcribeResponse>;

// Notes in the script document, map `readerNotes`, keyed by id

export const READER_NOTES_MAP = "readerNotes";

export const NOTE_KINDS = [
	"continuity",
	"character",
	"setup_payoff",
	"clarity",
] as const;
export const noteKind = z.enum(NOTE_KINDS);
export type NoteKind = z.infer<typeof noteKind>;

export const NOTE_STATUSES = ["open", "resolved", "dismissed"] as const;
export const noteStatus = z.enum(NOTE_STATUSES);
export type NoteStatus = z.infer<typeof noteStatus>;

export const readerNote = z.object({
	id: z.string(),
	kind: noteKind,
	text: z.string(),
	quote: z.string(),
	anchor: readerAnchor,
	lineHash: z.string(),
	status: noteStatus,
	askedBy: z.object({ id: z.string(), name: z.string() }),
	createdAt: z.string(),
});
export type ReaderNote = z.infer<typeof readerNote>;

// GET /api/projects/:id/reader/notes: how many notes are open, for places without the script
// open (the Desk).
export const readerNotesCount = z.object({ open: z.number().int() });
export type ReaderNotesCount = z.infer<typeof readerNotesCount>;
