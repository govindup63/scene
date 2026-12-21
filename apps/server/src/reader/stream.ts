import type { ReaderEvent, ReaderUsage } from "@scene/shared";
import { ReaderAborted, ReaderModelError } from "./model/types";

export type Send = (event: ReaderEvent) => void;

export interface Revoked {
	code: string;
	message: string;
}

const encoder = new TextEncoder();
const WATCH_MS = 500;

// Answers with server-sent events, one `data: <json>` line per event. The model is stopped when
// the client goes away, or when `watch` reports that the caller may no longer use the Reader.
// The stream always ends with `done` or `error`, unless the client has already left.
export function eventStream(options: {
	request: Request;
	watch: () => Promise<Revoked | null>;
	run: (send: Send, signal: AbortSignal) => Promise<void>;
}): Response {
	const controller = new AbortController();
	options.request.signal.addEventListener("abort", () => controller.abort());
	let closed = false;

	const body = new ReadableStream<Uint8Array>({
		async start(stream) {
			const send: Send = (event) => {
				if (!closed)
					stream.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
			};
			let revoked: Revoked | null = null;
			const timer = setInterval(() => {
				options
					.watch()
					.then((problem) => {
						if (problem && !revoked) {
							revoked = problem;
							controller.abort();
						}
					})
					.catch(() => {});
			}, WATCH_MS);
			try {
				await options.run(send, controller.signal);
			} catch (error) {
				if (revoked) send({ type: "error", ...(revoked as Revoked) });
				else if (error instanceof ReaderModelError) {
					send({ type: "error", code: error.code, message: error.message });
				} else if (
					!(error instanceof ReaderAborted) &&
					!controller.signal.aborted
				) {
					console.error(
						"Reader request failed:",
						error instanceof Error ? `${error.name}: ${error.message}` : error,
					);
					const failure = new ReaderModelError("unavailable");
					send({ type: "error", code: failure.code, message: failure.message });
				}
			} finally {
				clearInterval(timer);
				if (!closed) {
					closed = true;
					stream.close();
				}
			}
		},
		cancel() {
			closed = true;
			controller.abort();
		},
	});

	return new Response(body, {
		headers: {
			"content-type": "text/event-stream; charset=utf-8",
			"cache-control": "no-cache",
			"x-accel-buffering": "no",
		},
	});
}

// Reads a model's text stream to the end and returns its usage.
export async function drain(
	stream: AsyncGenerator<string, ReaderUsage>,
	onText: (text: string) => void,
): Promise<ReaderUsage> {
	for (;;) {
		const next = await stream.next();
		if (next.done) return next.value;
		onText(next.value);
	}
}
