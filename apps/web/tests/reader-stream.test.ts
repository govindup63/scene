import type { ReaderEvent } from "@scene/shared";
import { describe, expect, it, vi } from "vitest";
import { readEvents, StreamDropped } from "../src/features/reader/stream";
import { ApiError, api } from "../src/lib/api";

const encoder = new TextEncoder();

// A body that hands over `chunks` one by one, then ends, fails, or waits for ever.
function body(
	chunks: (string | Uint8Array)[],
	end: "close" | "fail" | "hang" = "close",
): ReadableStream<Uint8Array> {
	let index = 0;
	return new ReadableStream({
		pull(controller) {
			const chunk = chunks[index++];
			if (chunk !== undefined) {
				controller.enqueue(
					typeof chunk === "string" ? encoder.encode(chunk) : chunk,
				);
				return;
			}
			if (end === "close") controller.close();
			else if (end === "fail") controller.error(new TypeError("network"));
			else return new Promise(() => {});
		},
	});
}

async function collect(
	stream: AsyncIterable<ReaderEvent>,
): Promise<ReaderEvent[]> {
	const events: ReaderEvent[] = [];
	for await (const event of stream) events.push(event);
	return events;
}

const read: ReaderEvent = {
	type: "read",
	pages: 3,
	scenes: 2,
	boards: 1,
	images: 0,
	transcripts: 0,
	left_out: null,
};
const done: ReaderEvent = {
	type: "done",
	usage: { inputTokens: 10, outputTokens: 4 },
};
const line = (event: unknown) => `data: ${JSON.stringify(event)}\n\n`;

describe("readEvents", () => {
	it("reads one event per data line, whatever the chunks split", async () => {
		const text = `${line(read)}${line({ type: "text", delta: "Meera’s key" })}: a comment\n\n${line(done)}`;
		const bytes = encoder.encode(text);
		// Split inside a JSON value and inside the three bytes of the curly apostrophe.
		const apostrophe = text.indexOf("’");
		const at = encoder.encode(text.slice(0, apostrophe)).length + 1;
		const chunks = [bytes.slice(0, 7), bytes.slice(7, at), bytes.slice(at)];
		const events = await collect(readEvents<ReaderEvent>(body(chunks)));
		expect(events).toEqual([
			read,
			{ type: "text", delta: "Meera’s key" },
			done,
		]);
	});

	it("reads a stream sent one character at a time", async () => {
		const text = line(read) + line(done);
		const events = await collect(readEvents<ReaderEvent>(body([...text])));
		expect(events).toEqual([read, done]);
	});

	it("passes an error event on and stops there", async () => {
		const error = {
			type: "error",
			code: "reader_unavailable",
			message: "no",
		};
		const events = await collect(
			readEvents(
				body(
					[line(read), line({ type: "text", delta: "Half" }), line(error)],
					"hang",
				),
			),
		);
		expect(events).toEqual([read, { type: "text", delta: "Half" }, error]);
	});

	it("says the connection dropped when the stream ends before done", async () => {
		const events: ReaderEvent[] = [];
		await expect(async () => {
			for await (const event of readEvents<ReaderEvent>(
				body([line(read), line({ type: "text", delta: "Hal" })]),
			))
				events.push(event);
		}).rejects.toBeInstanceOf(StreamDropped);
		expect(events).toHaveLength(2);
	});

	it("says the connection dropped when reading fails mid-stream", async () => {
		await expect(
			collect(readEvents<ReaderEvent>(body([line(read)], "fail"))),
		).rejects.toBeInstanceOf(StreamDropped);
	});

	it("stops at once when aborted, while waiting for more", async () => {
		const controller = new AbortController();
		const events: ReaderEvent[] = [];
		const reading = (async () => {
			for await (const event of readEvents<ReaderEvent>(
				body([line(read)], "hang"),
				controller.signal,
			)) {
				events.push(event);
				controller.abort();
			}
		})();
		await expect(reading).rejects.toMatchObject({ name: "AbortError" });
		expect(events).toEqual([read]);
	});
});

describe("api.reader.ask", () => {
	it("posts the conversation and reads the answer as it arrives", async () => {
		const fetchMock = vi.fn(
			async () =>
				new Response(
					body([line(read), line({ type: "text", delta: "Yes." }), line(done)]),
					{ headers: { "content-type": "text/event-stream" } },
				),
		);
		vi.stubGlobal("fetch", fetchMock);
		const messages = [{ role: "user" as const, content: "Where is the key?" }];
		const events = await collect(
			api.reader.ask("p 1", { messages }, new AbortController().signal),
		);
		expect(events.map((event) => event.type)).toEqual(["read", "text", "done"]);
		const [path, init] = fetchMock.mock.calls[0] as unknown as [
			string,
			RequestInit,
		];
		expect(path).toBe("/api/projects/p%201/reader/ask");
		expect(init.method).toBe("POST");
		expect(JSON.parse(String(init.body))).toEqual({ messages });
		expect(new Headers(init.headers).get("accept")).toBe("text/event-stream");
	});

	it("turns a refusal before the stream into an ApiError with the contract's code", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(
				async () =>
					new Response(
						JSON.stringify({
							error: { code: "reader_limit", message: "Limit reached" },
						}),
						{ status: 429, headers: { "content-type": "application/json" } },
					),
			),
		);
		const error = await collect(
			api.reader.ask("p1", { messages: [] }, new AbortController().signal),
		).catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ApiError);
		expect(error).toMatchObject({ status: 429, code: "reader_limit" });
	});

	it("closes the request when Stop aborts it", async () => {
		let seen: AbortSignal | undefined;
		vi.stubGlobal(
			"fetch",
			vi.fn(async (_path: string, init: RequestInit) => {
				seen = init.signal ?? undefined;
				return new Response(body([line(read)], "hang"));
			}),
		);
		const stop = new AbortController();
		const reading = (async () => {
			for await (const event of api.reader.ask(
				"p1",
				{ messages: [] },
				stop.signal,
			))
				if (event.type === "read") stop.abort();
		})();
		await expect(reading).rejects.toMatchObject({ name: "AbortError" });
		expect(seen?.aborted).toBe(true);
	});

	it("reports a server it cannot reach as a network error", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => {
				throw new TypeError("Failed to fetch");
			}),
		);
		const error = await collect(
			api.reader.ask("p1", { messages: [] }, new AbortController().signal),
		).catch((caught: unknown) => caught);
		expect(error).toMatchObject({ code: "network_error" });
	});
});
