import { randomUUID } from "node:crypto";
import type { ReaderEvent } from "@scene/shared";
import { waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	Conversation,
	conversationFor,
	historyOf,
} from "../src/features/reader/ask/conversation";
import { withTrailingPunctuation } from "../src/features/reader/ask/Exchanges";
import { failureFor, failureForCode } from "../src/features/reader/failures";
import { ApiError } from "../src/lib/api";
import { doneEvent, fakeIndexedDB, mockAsk, readEvent } from "./reader-helpers";

const anchor = { type: { client: 1, clock: 0 }, item: { client: 1, clock: 9 } };
const scriptRef: ReaderEvent = {
	type: "ref",
	ref: { kind: "script", anchor, sceneNumber: 12, label: "Sc. 12, MEERA" },
};
const boardRef: ReaderEvent = {
	type: "ref",
	ref: {
		kind: "board",
		boardId: "b1",
		itemId: "i1",
		label: "The key stays hidden",
	},
};

function fresh(): Conversation {
	return conversationFor("u1", `p-${randomUUID()}`);
}

function last(conversation: Conversation) {
	const exchange = conversation.getState().exchanges.at(-1);
	if (!exchange) throw new Error("no exchange");
	return exchange;
}

async function loaded(conversation: Conversation) {
	await waitFor(() => expect(conversation.getState().loaded).toBe(true));
	return conversation;
}

let online = true;
beforeEach(() => {
	online = true;
	vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
	fakeIndexedDB();
});
afterEach(() => vi.restoreAllMocks());

describe("asking", () => {
	it("shows Reading until the first words, then the answer as it arrives with references in place", async () => {
		const calls = mockAsk();
		const conversation = await loaded(fresh());
		conversation.ask("  Where was the key last seen?  ");
		expect(last(conversation)).toMatchObject({
			question: "Where was the key last seen?",
			status: "reading",
			answer: [],
		});
		await waitFor(() => expect(calls).toHaveLength(1));
		const { stream } = calls[0] ?? {};
		if (!stream) throw new Error("no request");
		stream.send(readEvent);
		const { type: _, ...read } = readEvent as Extract<
			ReaderEvent,
			{ type: "read" }
		>;
		await waitFor(() => expect(last(conversation).read).toEqual(read));
		expect(last(conversation).status).toBe("reading");
		stream.send({ type: "text", delta: "In the drawer, " });
		stream.send(scriptRef);
		stream.send({ type: "text", delta: ", then " });
		stream.send({ type: "text", delta: "on the board " });
		stream.send(boardRef);
		stream.send({ type: "text", delta: "." });
		await waitFor(() => expect(last(conversation).status).toBe("writing"));
		stream.send(doneEvent);
		await waitFor(() => expect(last(conversation).status).toBe("done"));
		expect(last(conversation).answer).toEqual([
			{ type: "text", text: "In the drawer, " },
			{ type: "ref", ref: scriptRef.type === "ref" ? scriptRef.ref : null },
			{ type: "text", text: ", then on the board " },
			{ type: "ref", ref: boardRef.type === "ref" ? boardRef.ref : null },
			{ type: "text", text: "." },
		]);
		expect(conversation.getState().busy).toBe(false);
	});

	it("sends the conversation so far with a follow-up, references written as their labels", async () => {
		const calls = mockAsk();
		const conversation = await loaded(fresh());
		conversation.ask("Where is the key?");
		await waitFor(() => expect(calls).toHaveLength(1));
		const first = calls[0]?.stream;
		first?.send(readEvent);
		first?.send({ type: "text", delta: "In " });
		first?.send(scriptRef);
		first?.send(doneEvent);
		await waitFor(() => expect(last(conversation).status).toBe("done"));
		conversation.ask("Who took it?");
		await waitFor(() => expect(calls).toHaveLength(2));
		expect(calls[1]?.body).toEqual({
			messages: [
				{ role: "user", content: "Where is the key?" },
				{ role: "reader", content: "In [Sc. 12, MEERA]" },
				{ role: "user", content: "Who took it?" },
			],
		});
	});

	it("sends where the writer's cursor is, when there is one", async () => {
		const calls = mockAsk();
		const conversation = await loaded(fresh());
		conversation.ask("What happens next?", { anchor });
		await waitFor(() => expect(calls).toHaveLength(1));
		expect(calls[0]?.body).toMatchObject({ at: { anchor } });
	});

	it("leaves out failed answers, which are partial, and keeps what was stopped", () => {
		expect(
			historyOf([
				{
					id: "1",
					question: "One?",
					answer: [{ type: "text", text: "Because" }],
					read: null,
					status: "failed",
					failure: failureFor(new ApiError(502, "reader_unavailable", "")),
				},
				{
					id: "2",
					question: "Two?",
					answer: [{ type: "text", text: "Half an" }],
					read: null,
					status: "stopped",
					failure: null,
				},
			]),
		).toEqual([
			{ role: "user", content: "Two?" },
			{ role: "reader", content: "Half an" },
		]);
	});

	it("ignores an empty question and a second question while one is being answered", async () => {
		const calls = mockAsk();
		const conversation = await loaded(fresh());
		conversation.ask("   ");
		expect(conversation.getState().exchanges).toEqual([]);
		conversation.ask("First?");
		conversation.ask("Second?");
		expect(conversation.getState().exchanges).toHaveLength(1);
		await waitFor(() => expect(calls).toHaveLength(1));
	});
});

describe("stopping", () => {
	it("stops at once, closes the request, and keeps what was written", async () => {
		const calls = mockAsk();
		const conversation = await loaded(fresh());
		conversation.ask("Tell me about Meera.");
		await waitFor(() => expect(calls).toHaveLength(1));
		calls[0]?.stream.send(readEvent);
		calls[0]?.stream.send({ type: "text", delta: "Meera is the" });
		await waitFor(() => expect(last(conversation).status).toBe("writing"));
		conversation.stop();
		expect(last(conversation).status).toBe("stopped");
		expect(conversation.getState().busy).toBe(false);
		expect(calls[0]?.signal.aborted).toBe(true);
		expect(last(conversation).answer).toEqual([
			{ type: "text", text: "Meera is the" },
		]);
		expect(last(conversation).failure).toBeNull();
	});
});

describe("when it goes wrong", () => {
	it.each([
		[
			"reader_unavailable",
			"The Reader could not reach the model. Your script is unaffected.",
			true,
		],
		["reader_declined", "The Reader declined to answer that.", false],
		[
			"reader_limit",
			"This instance has reached its limit for the month.",
			false,
		],
	])(
		"an error event %s mid-answer says so in one sentence",
		async (code, sentence, retry) => {
			const calls = mockAsk();
			const conversation = await loaded(fresh());
			conversation.ask("Why?");
			await waitFor(() => expect(calls).toHaveLength(1));
			calls[0]?.stream.send(readEvent);
			calls[0]?.stream.send({ type: "text", delta: "Because" });
			calls[0]?.stream.send({
				type: "error",
				code,
				message: sentence,
			});
			await waitFor(() => expect(last(conversation).status).toBe("failed"));
			expect(last(conversation).failure).toEqual({ sentence, retry });
			// What came before is kept, and shown as partial by the failure under it.
			expect(last(conversation).answer).toEqual([
				{ type: "text", text: "Because" },
			]);
		},
	);

	it.each([
		[
			"reader_limit",
			429,
			"This instance has reached its limit for the month.",
			false,
		],
		["reader_declined", 422, "The Reader declined to answer that.", false],
		[
			"reader_unavailable",
			502,
			"The Reader could not reach the model. Your script is unaffected.",
			true,
		],
	])(
		"a refusal %s before the answer says so",
		(code, status, sentence, retry) => {
			expect(failureFor(new ApiError(status, code, sentence))).toEqual({
				sentence,
				retry,
			});
		},
	);

	it("shows the server's own sentence for the Reader's errors, and its own when there is none", () => {
		expect(
			failureForCode("reader_declined", "The Reader declined to answer that."),
		).toEqual({
			sentence: "The Reader declined to answer that.",
			retry: false,
		});
		expect(failureForCode("reader_unavailable", "")).toEqual({
			sentence:
				"The Reader could not reach the model. Your script is unaffected.",
			retry: true,
		});
	});

	it.each([
		["reader_off", "The Reader was turned off for this project."],
		["forbidden", "You no longer have access to this project."],
	])(
		"stops with %s when access or the switch changes mid-answer, and says the state changed",
		(code, message) => {
			expect(failureForCode(code, message)).toEqual({
				sentence: message,
				retry: false,
				stale: true,
			});
		},
	);

	it("says the key was rejected when the server says the provider refused it", () => {
		// The contract has no code of its own for this: the server sends reader_unavailable with
		// the sentence for a rejected key.
		const rejected =
			"The connection to the model failed. An admin can fix it in settings.";
		expect(
			failureFor(new ApiError(502, "reader_unavailable", rejected)),
		).toEqual({
			sentence:
				"The connection to the model failed. An admin can fix it in settings.",
			retry: false,
		});
	});

	it("says the Reader needs a connection when offline, without sending anything", async () => {
		const calls = mockAsk();
		const conversation = await loaded(fresh());
		online = false;
		conversation.ask("Where?");
		await waitFor(() => expect(last(conversation).status).toBe("failed"));
		expect(calls).toHaveLength(0);
		expect(last(conversation).failure).toEqual({
			sentence: "The Reader needs a connection. Your notes are still here.",
			retry: true,
		});
	});

	it("says the model could not be reached when the stream is cut off", async () => {
		const calls = mockAsk();
		const conversation = await loaded(fresh());
		conversation.ask("Where?");
		await waitFor(() => expect(calls).toHaveLength(1));
		calls[0]?.stream.send(readEvent);
		calls[0]?.stream.send({ type: "text", delta: "In the" });
		calls[0]?.stream.fail();
		await waitFor(() => expect(last(conversation).status).toBe("failed"));
		expect(last(conversation).failure?.sentence).toBe(
			"The Reader could not reach the model. Your script is unaffected.",
		);
	});

	it("tries the same question again, in place", async () => {
		const calls = mockAsk();
		const conversation = await loaded(fresh());
		conversation.ask("Where?");
		await waitFor(() => expect(calls).toHaveLength(1));
		calls[0]?.stream.send({
			type: "error",
			code: "reader_unavailable",
			message: "down",
		});
		await waitFor(() => expect(last(conversation).status).toBe("failed"));
		conversation.retry();
		expect(conversation.getState().exchanges).toHaveLength(1);
		expect(last(conversation)).toMatchObject({
			question: "Where?",
			status: "reading",
			failure: null,
			answer: [],
		});
		await waitFor(() => expect(calls).toHaveLength(2));
		expect(calls[1]?.body).toEqual({
			messages: [{ role: "user", content: "Where?" }],
		});
	});
});

describe("keeping conversations", () => {
	it("keeps each person's conversation per project in this browser, and New conversation clears it", async () => {
		const calls = mockAsk();
		const projectId = `p-${randomUUID()}`;
		const conversation = await loaded(conversationFor("u1", projectId));
		conversation.ask("Where?");
		await waitFor(() => expect(calls).toHaveLength(1));
		calls[0]?.stream.send(readEvent);
		calls[0]?.stream.send({ type: "text", delta: "Here " });
		calls[0]?.stream.send(scriptRef);
		calls[0]?.stream.send(doneEvent);
		await waitFor(() => expect(last(conversation).status).toBe("done"));

		// Another person on the same project starts empty.
		const other = await loaded(conversationFor("u2", projectId));
		expect(other.getState().exchanges).toEqual([]);

		// A new page load reads the conversation back.
		const reloaded = await loaded(
			new Conversation(projectId, `u1/${projectId}`),
		);
		expect(reloaded.getState().exchanges).toEqual(
			conversation.getState().exchanges,
		);

		reloaded.clear();
		expect(reloaded.getState().exchanges).toEqual([]);
		// Saving is not awaited by anyone; a real reload comes long after it.
		await new Promise((resolve) => setTimeout(resolve, 20));
		const again = await loaded(new Conversation(projectId, `u1/${projectId}`));
		expect(again.getState().exchanges).toEqual([]);
	});

	it("asks at once while the saved conversation is still being read, and keeps both", async () => {
		const calls = mockAsk();
		const projectId = `p-${randomUUID()}`;
		const first = await loaded(conversationFor("u1", projectId));
		first.ask("Saved?");
		await waitFor(() => expect(calls).toHaveLength(1));
		calls[0]?.stream.send(readEvent);
		calls[0]?.stream.send({ type: "text", delta: "Yes." });
		calls[0]?.stream.send(doneEvent);
		await waitFor(() => expect(last(first).status).toBe("done"));
		await new Promise((resolve) => setTimeout(resolve, 20));

		const reloaded = new Conversation(projectId, `u1/${projectId}`);
		expect(reloaded.getState().loaded).toBe(false);
		reloaded.ask("New?");
		await waitFor(() => expect(calls).toHaveLength(2));
		await waitFor(() => expect(reloaded.getState().loaded).toBe(true));
		expect(reloaded.getState().exchanges.map((e) => e.question)).toEqual([
			"Saved?",
			"New?",
		]);
	});

	it("keeps an answer cut short by a reload as stopped, not as still writing", async () => {
		const calls = mockAsk();
		const projectId = `p-${randomUUID()}`;
		const conversation = await loaded(conversationFor("u1", projectId));
		conversation.ask("Where?");
		await waitFor(() => expect(calls).toHaveLength(1));
		calls[0]?.stream.send(readEvent);
		calls[0]?.stream.send({ type: "text", delta: "Half" });
		await waitFor(() => expect(last(conversation).status).toBe("writing"));
		const reloaded = await loaded(
			new Conversation(projectId, `u1/${projectId}`),
		);
		await waitFor(() =>
			expect(reloaded.getState().exchanges.at(-1)?.status).toBe("stopped"),
		);
	});
});

describe("punctuation after a reference", () => {
	const ref = {
		kind: "board",
		boardId: "b",
		itemId: "i",
		label: "Key",
	} as const;

	it("goes with the reference, so it never starts a line of its own", () => {
		expect(
			withTrailingPunctuation([
				{ type: "text", text: "It is in " },
				{ type: "ref", ref },
				{ type: "text", text: ". Then it moves." },
			]),
		).toEqual([
			{ type: "text", text: "It is in " },
			{ type: "ref", ref, after: "." },
			{ type: "text", text: " Then it moves." },
		]);
	});

	it("takes closing brackets and several marks together", () => {
		expect(
			withTrailingPunctuation([
				{ type: "text", text: "(see " },
				{ type: "ref", ref },
				{ type: "text", text: ")." },
			]),
		).toEqual([
			{ type: "text", text: "(see " },
			{ type: "ref", ref, after: ")." },
		]);
	});

	it("leaves words after a space alone", () => {
		expect(
			withTrailingPunctuation([
				{ type: "ref", ref },
				{ type: "text", text: " and more" },
			]),
		).toEqual([
			{ type: "ref", ref, after: "" },
			{ type: "text", text: " and more" },
		]);
	});
});
