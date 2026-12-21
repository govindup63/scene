import { describe, expect, it } from "vitest";
import {
	askRequest,
	interviewRequest,
	notesRequest,
	parseStatelessMessage,
	projectReaderState,
	readerEvent,
	readerNote,
	readerRef,
	suggestRequest,
	updateReaderSettingsRequest,
} from "../src/index";

const anchor = {
	type: { client: 1, clock: 0 },
	item: { client: 1, clock: 4 },
	assoc: 0,
};

describe("reader schemas", () => {
	it("accepts the admin update shapes in the contract", () => {
		expect(updateReaderSettingsRequest.safeParse({ kind: null }).success).toBe(
			true,
		);
		expect(
			updateReaderSettingsRequest.safeParse({
				kind: "openrouter",
				apiKey: "sk-or-1234",
				model: "anthropic/claude-sonnet-5.5",
				monthlyTokenLimit: 1000000,
			}).success,
		).toBe(true);
		expect(
			updateReaderSettingsRequest.safeParse({
				kind: "openai_compatible",
				baseUrl: "http://192.168.1.20:11434/v1",
				model: "llama",
			}).success,
		).toBe(true);
		expect(
			updateReaderSettingsRequest.safeParse({ kind: "openai" }).success,
		).toBe(false);
		expect(
			updateReaderSettingsRequest.safeParse({
				kind: "openai_compatible",
				baseUrl: "not an address",
			}).success,
		).toBe(false);
		expect(
			updateReaderSettingsRequest.safeParse({
				kind: "openrouter",
				monthlyTokenLimit: -1,
			}).success,
		).toBe(false);
	});

	it("requires a question to end an ask conversation", () => {
		expect(
			askRequest.safeParse({ messages: [{ role: "user", content: "Where?" }] })
				.success,
		).toBe(true);
		expect(askRequest.safeParse({ messages: [] }).success).toBe(false);
		expect(
			askRequest.safeParse({
				messages: [
					{ role: "user", content: "Where?" },
					{ role: "reader", content: "Sc. 4" },
				],
			}).success,
		).toBe(false);
		expect(
			askRequest.safeParse({
				messages: [{ role: "user", content: "Where?" }],
				at: { anchor },
			}).success,
		).toBe(true);
	});

	it("checks suggest, interview, and notes requests", () => {
		expect(
			suggestRequest.safeParse({
				mode: "alternatives",
				from: { anchor },
				to: { anchor },
			}).success,
		).toBe(true);
		expect(
			suggestRequest.safeParse({
				mode: "replace",
				from: { anchor },
				to: { anchor },
			}).success,
		).toBe(false);
		expect(
			interviewRequest.safeParse({
				characterId: "c1",
				messages: [{ role: "user", content: "What do you want?" }],
			}).success,
		).toBe(true);
		expect(
			interviewRequest.safeParse({
				characterId: "c1",
				messages: [{ role: "reader", content: "x" }],
			}).success,
		).toBe(false);
		expect(notesRequest.safeParse({ scope: "scene" }).success).toBe(true);
		expect(notesRequest.safeParse({ scope: "act" }).success).toBe(false);
	});

	it("describes every stream event", () => {
		const events = [
			{
				type: "read",
				pages: 3,
				scenes: 2,
				boards: 1,
				images: 0,
				transcripts: 0,
				left_out: null,
			},
			{ type: "text", delta: "In " },
			{
				type: "ref",
				ref: { kind: "script", anchor, sceneNumber: 2, label: "Sc. 2" },
			},
			{
				type: "ref",
				ref: { kind: "board", boardId: "b", itemId: "i", label: "Meera is" },
			},
			{
				type: "suggestion",
				index: 0,
				elements: [{ type: "dialogue", content: [{ text: "No." }] }],
			},
			{ type: "built", notes: 4, lines: 37 },
			{ type: "section", name: "needs_work" },
			{ type: "done", usage: { inputTokens: 10, outputTokens: 2 } },
			{ type: "error", code: "reader_unavailable", message: "x" },
		];
		for (const event of events) {
			expect(readerEvent.safeParse(event).success).toBe(true);
		}
		expect(
			readerEvent.safeParse({ type: "section", name: "ending" }).success,
		).toBe(false);
		expect(
			readerRef.safeParse({ kind: "script", anchor, label: "Sc. 1" }).success,
		).toBe(false);
	});

	it("describes a note in the script document", () => {
		expect(
			readerNote.safeParse({
				id: "n1",
				kind: "setup_payoff",
				text: "The gun never comes back.",
				quote: "A revolver in the drawer.",
				anchor,
				lineHash: "abc",
				status: "open",
				askedBy: { id: "u1", name: "Asha" },
				createdAt: "2026-12-20T10:00:00.000Z",
			}).success,
		).toBe(true);
	});

	it("parses the project state and the reader-changed message", () => {
		expect(
			projectReaderState.safeParse({
				connected: false,
				enabled: false,
				canUse: false,
				providerLabel: null,
				model: null,
				destination: null,
				transcription: false,
				images: false,
				enabledBy: null,
			}).success,
		).toBe(true);
		expect(parseStatelessMessage('{"type":"reader-changed"}')).toEqual({
			type: "reader-changed",
		});
	});
});
