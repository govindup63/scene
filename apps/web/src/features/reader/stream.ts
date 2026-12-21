// The Reader's streaming endpoints answer server-sent events, one `data: <json>` line per event,
// and always end with a `done` or an `error` event. A stream that stops before either was cut
// off, and what arrived before it is partial.

export class StreamDropped extends Error {
	constructor() {
		super("The connection closed before the Reader finished.");
		this.name = "StreamDropped";
	}
}

function aborted(): DOMException {
	return new DOMException("The Reader was stopped.", "AbortError");
}

function* parseLines<E>(lines: string[]): Generator<E> {
	for (const line of lines) {
		if (!line.startsWith("data:")) continue;
		const data = line.slice(5).trim();
		if (data) yield JSON.parse(data) as E;
	}
}

export async function* readEvents<E extends { type: string }>(
	body: ReadableStream<Uint8Array>,
	signal?: AbortSignal,
): AsyncGenerator<E> {
	const reader = body.getReader();
	const decoder = new TextDecoder();
	let buffer = "";
	// A pending read only settles when more arrives, so Stop has to end it from outside.
	const stop = new Promise<never>((_, reject) => {
		if (!signal) return;
		const onAbort = () => reject(aborted());
		if (signal.aborted) onAbort();
		else signal.addEventListener("abort", onAbort, { once: true });
	});
	stop.catch(() => {});
	try {
		while (true) {
			let chunk: ReadableStreamReadResult<Uint8Array>;
			try {
				chunk = await Promise.race([reader.read(), stop]);
			} catch (error) {
				if (signal?.aborted) throw aborted();
				throw error instanceof DOMException && error.name === "AbortError"
					? error
					: new StreamDropped();
			}
			buffer += decoder.decode(chunk.value, { stream: !chunk.done });
			const lines = buffer.split("\n");
			buffer = chunk.done ? "" : (lines.pop() ?? "");
			for (const event of parseLines<E>(lines)) {
				yield event;
				if (event.type === "done" || event.type === "error") return;
			}
			if (chunk.done) throw new StreamDropped();
		}
	} finally {
		reader.cancel().catch(() => {});
	}
}
