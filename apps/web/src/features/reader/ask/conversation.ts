import type {
	AskMessage,
	ReaderAt,
	ReaderEvent,
	ReaderRef,
	ReadSummary,
} from "@scene/shared";
import { api } from "../../../lib/api";
import {
	type Failure,
	failureFor,
	failureForCode,
	isOnline,
	OFFLINE,
} from "../failures";
import { loadExchanges, saveExchanges } from "./store";

export type Segment =
	{ type: "text"; text: string } | { type: "ref"; ref: ReaderRef };

// One question and the Reader's answer. `reading` is before the first words arrive.
export interface Exchange {
	id: string;
	question: string;
	answer: Segment[];
	read: ReadSummary | null;
	status: "reading" | "writing" | "done" | "stopped" | "failed";
	failure: Failure | null;
}

export interface ConversationState {
	loaded: boolean;
	busy: boolean;
	exchanges: Exchange[];
}

export function answerText(answer: Segment[]): string {
	return answer
		.map((segment) =>
			segment.type === "text" ? segment.text : `[${segment.ref.label}]`,
		)
		.join("");
}

// The conversation so far, as the next request sends it. A failed answer is partial, so it is
// left out with its question, as is one stopped before any words.
export function historyOf(exchanges: Exchange[]): AskMessage[] {
	const messages: AskMessage[] = [];
	for (const exchange of exchanges) {
		if (exchange.status === "failed") continue;
		const answer = answerText(exchange.answer).trim();
		if (!answer) continue;
		messages.push({ role: "user", content: exchange.question });
		messages.push({ role: "reader", content: answer });
	}
	return messages;
}

function append(answer: Segment[], event: ReaderEvent): Segment[] {
	if (event.type === "text") {
		const previous = answer.at(-1);
		if (previous?.type === "text")
			return [
				...answer.slice(0, -1),
				{ type: "text", text: previous.text + event.delta },
			];
		return [...answer, { type: "text", text: event.delta }];
	}
	if (event.type === "ref") return [...answer, { type: "ref", ref: event.ref }];
	return answer;
}

// An answer still being written when the page went away was cut short.
function settled(exchange: Exchange): Exchange {
	return exchange.status === "reading" || exchange.status === "writing"
		? { ...exchange, status: "stopped" }
		: exchange;
}

const SAVE_WHILE_WRITING_MS = 1000;

// One person's conversation with the Reader about one project. The panel and the focus-mode
// field show the same one, and it carries on if either closes.
export class Conversation {
	private state: ConversationState = {
		loaded: false,
		busy: false,
		exchanges: [],
	};
	private readonly listeners = new Set<() => void>();
	private controller: AbortController | null = null;
	private saving: Promise<void> = Promise.resolve();
	private lastSave = 0;

	constructor(
		private readonly projectId: string,
		private readonly storageKey: string,
	) {
		// Reading the saved conversation can take seconds in a new browser profile, so asking
		// does not wait for it: what was saved goes before anything asked meanwhile.
		void loadExchanges(storageKey).then((exchanges) => {
			const asked = this.state.exchanges;
			this.set({
				loaded: true,
				exchanges: [...exchanges.map(settled), ...asked],
			});
			if (asked.length > 0) this.save();
		});
	}

	getState = (): ConversationState => this.state;

	subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};

	private set(patch: Partial<ConversationState>) {
		this.state = { ...this.state, ...patch };
		for (const listener of this.listeners) listener();
	}

	private save() {
		// Saving before the saved conversation is read would write over it.
		if (!this.state.loaded) return;
		this.lastSave = Date.now();
		const exchanges = this.state.exchanges.map(settled);
		this.saving = this.saving.then(() =>
			saveExchanges(this.storageKey, exchanges),
		);
	}

	private update(id: string, change: (exchange: Exchange) => Exchange) {
		this.set({
			exchanges: this.state.exchanges.map((exchange) =>
				exchange.id === id ? change(exchange) : exchange,
			),
		});
	}

	ask(question: string, at?: ReaderAt) {
		const text = question.trim();
		if (!text || this.state.busy) return;
		const exchange: Exchange = {
			id: crypto.randomUUID(),
			question: text,
			answer: [],
			read: null,
			status: "reading",
			failure: null,
		};
		const history = historyOf(this.state.exchanges);
		this.set({ exchanges: [...this.state.exchanges, exchange] });
		void this.run(
			exchange.id,
			[...history, { role: "user", content: text }],
			at,
		);
	}

	retry() {
		const exchange = this.state.exchanges.at(-1);
		if (!exchange || this.state.busy || exchange.status !== "failed") return;
		this.update(exchange.id, (current) => ({
			...current,
			answer: [],
			read: null,
			status: "reading",
			failure: null,
		}));
		const history = historyOf(this.state.exchanges.slice(0, -1));
		void this.run(exchange.id, [
			...history,
			{ role: "user", content: exchange.question },
		]);
	}

	stop() {
		const controller = this.controller;
		if (!controller) return;
		this.controller = null;
		controller.abort();
		const exchange = this.state.exchanges.at(-1);
		if (exchange)
			this.update(exchange.id, (current) => ({
				...current,
				status: "stopped",
			}));
		this.set({ busy: false });
		this.save();
	}

	clear() {
		this.stop();
		this.set({ exchanges: [] });
		this.save();
	}

	private finish(
		id: string,
		status: Exchange["status"],
		failure: Failure | null,
	) {
		this.controller = null;
		this.update(id, (current) => ({ ...current, status, failure }));
		this.set({ busy: false });
		this.save();
	}

	private async run(id: string, messages: AskMessage[], at?: ReaderAt) {
		if (!isOnline()) {
			this.finish(id, "failed", OFFLINE);
			return;
		}
		const controller = new AbortController();
		this.controller = controller;
		this.set({ busy: true });
		this.save();
		try {
			const events = api.reader.ask(
				this.projectId,
				at ? { messages, at } : { messages },
				controller.signal,
			);
			for await (const event of events) {
				if (this.controller !== controller) return;
				if (event.type === "read") {
					const { type: _, ...read } = event;
					this.update(id, (current) => ({ ...current, read }));
				} else if (event.type === "text" || event.type === "ref") {
					this.update(id, (current) => ({
						...current,
						status: "writing",
						answer: append(current.answer, event),
					}));
					if (Date.now() - this.lastSave > SAVE_WHILE_WRITING_MS) this.save();
				} else if (event.type === "done") {
					this.finish(id, "done", null);
				} else if (event.type === "error") {
					this.finish(id, "failed", failureForCode(event.code, event.message));
				}
			}
		} catch (error) {
			if (this.controller !== controller) return;
			this.finish(id, "failed", failureFor(error));
		}
	}
}

const conversations = new Map<string, Conversation>();

export function conversationFor(
	userId: string,
	projectId: string,
): Conversation {
	const key = `${userId}/${projectId}`;
	let conversation = conversations.get(key);
	if (!conversation) {
		conversation = new Conversation(projectId, key);
		conversations.set(key, conversation);
	}
	return conversation;
}
