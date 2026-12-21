import type { BuiltEvent, InterviewMessage } from "@scene/shared";
import { api } from "../../../lib/api";
import { loadExchanges, saveExchanges } from "../ask/store";
import {
	type Failure,
	failureFor,
	failureForCode,
	isOnline,
	OFFLINE,
} from "../failures";

export type Built = Omit<BuiltEvent, "type">;

// One question to the character and their answer. `reading` is before the first words arrive.
export interface InterviewExchange {
	id: string;
	question: string;
	answer: string;
	built: Built | null;
	status: "reading" | "writing" | "done" | "stopped" | "failed";
	failure: Failure | null;
	// Kept as a note in the character's frame.
	kept: boolean;
}

export interface InterviewState {
	loaded: boolean;
	busy: boolean;
	exchanges: InterviewExchange[];
	// The server's sentence when there is nothing to build the character from yet.
	nothing: string | null;
}

// The interview so far, as the next request sends it. Failed answers are partial and left out
// with their questions, as are answers stopped before any words.
export function historyOf(exchanges: InterviewExchange[]): InterviewMessage[] {
	const messages: InterviewMessage[] = [];
	for (const exchange of exchanges) {
		if (exchange.status === "failed" || !exchange.answer.trim()) continue;
		messages.push({ role: "user", content: exchange.question });
		messages.push({ role: "character", content: exchange.answer.trim() });
	}
	return messages;
}

// What the latest answer was built from.
export function latestBuilt(exchanges: InterviewExchange[]): Built | null {
	for (let index = exchanges.length - 1; index >= 0; index--) {
		const built = exchanges[index]?.built;
		if (built) return built;
	}
	return null;
}

function settled(exchange: InterviewExchange): InterviewExchange {
	return exchange.status === "reading" || exchange.status === "writing"
		? { ...exchange, status: "stopped" }
		: exchange;
}

const SAVE_WHILE_WRITING_MS = 1000;

// One person's interview with one character. Like a conversation with the Reader, it is kept in
// this browser and carries on if the panel closes.
export class Interview {
	private state: InterviewState = {
		loaded: false,
		busy: false,
		exchanges: [],
		nothing: null,
	};
	private readonly listeners = new Set<() => void>();
	private controller: AbortController | null = null;
	private saving: Promise<void> = Promise.resolve();
	private lastSave = 0;

	constructor(
		private readonly projectId: string,
		private readonly characterId: string,
		private readonly storageKey: string,
	) {
		void loadExchanges<InterviewExchange>(storageKey).then((exchanges) => {
			const asked = this.state.exchanges;
			this.set({
				loaded: true,
				exchanges: [...exchanges.map(settled), ...asked],
			});
			if (asked.length > 0) this.save();
		});
	}

	getState = (): InterviewState => this.state;

	subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};

	private set(patch: Partial<InterviewState>) {
		this.state = { ...this.state, ...patch };
		for (const listener of this.listeners) listener();
	}

	// "Nothing to build from" is not kept: by the next visit the frame may have notes in it.
	private save() {
		if (!this.state.loaded) return;
		this.lastSave = Date.now();
		const exchanges = this.state.exchanges
			.filter((exchange) => exchange.failure?.sentence !== this.state.nothing)
			.map(settled);
		this.saving = this.saving.then(() =>
			saveExchanges(this.storageKey, exchanges),
		);
	}

	private update(
		id: string,
		change: (exchange: InterviewExchange) => InterviewExchange,
	) {
		this.set({
			exchanges: this.state.exchanges.map((exchange) =>
				exchange.id === id ? change(exchange) : exchange,
			),
		});
	}

	// Opening the interview again starts from whatever the character has now.
	reopen() {
		const { nothing, exchanges } = this.state;
		if (!nothing) return;
		this.set({
			nothing: null,
			exchanges: exchanges.filter(
				(exchange) => exchange.failure?.sentence !== nothing,
			),
		});
	}

	ask(question: string) {
		const text = question.trim();
		if (!text || this.state.busy || this.state.nothing) return;
		const exchange: InterviewExchange = {
			id: crypto.randomUUID(),
			question: text,
			answer: "",
			built: null,
			status: "reading",
			failure: null,
			kept: false,
		};
		const history = historyOf(this.state.exchanges);
		this.set({ exchanges: [...this.state.exchanges, exchange] });
		void this.run(exchange.id, [...history, { role: "user", content: text }]);
	}

	retry() {
		const exchange = this.state.exchanges.at(-1);
		if (!exchange || this.state.busy || exchange.status !== "failed") return;
		this.update(exchange.id, (current) => ({
			...current,
			answer: "",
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

	markKept(id: string) {
		this.update(id, (current) => ({ ...current, kept: true }));
		this.save();
	}

	private finish(
		id: string,
		status: InterviewExchange["status"],
		failure: Failure | null,
	) {
		this.controller = null;
		this.update(id, (current) => ({ ...current, status, failure }));
		this.set({ busy: false });
		this.save();
	}

	private async run(id: string, messages: InterviewMessage[]) {
		if (!isOnline()) {
			this.finish(id, "failed", OFFLINE);
			return;
		}
		const controller = new AbortController();
		this.controller = controller;
		this.set({ busy: true });
		this.save();
		try {
			const events = api.reader.interview(
				this.projectId,
				{ characterId: this.characterId, messages },
				controller.signal,
			);
			for await (const event of events) {
				if (this.controller !== controller) return;
				if (event.type === "built") {
					const { type: _, ...built } = event;
					this.update(id, (current) => ({ ...current, built }));
				} else if (event.type === "text") {
					this.update(id, (current) => ({
						...current,
						status: "writing",
						answer: current.answer + event.delta,
					}));
					if (Date.now() - this.lastSave > SAVE_WHILE_WRITING_MS) this.save();
				} else if (event.type === "done") {
					this.finish(id, "done", null);
				} else if (event.type === "error") {
					if (event.code === "reader_nothing_to_read") {
						this.set({ nothing: event.message });
						this.finish(id, "failed", {
							sentence: event.message,
							retry: false,
						});
					} else {
						this.finish(
							id,
							"failed",
							failureForCode(event.code, event.message),
						);
					}
				}
			}
		} catch (error) {
			if (this.controller !== controller) return;
			this.finish(id, "failed", failureFor(error));
		}
	}
}

const interviews = new Map<string, Interview>();

export function interviewFor(
	userId: string,
	projectId: string,
	characterId: string,
): Interview {
	const key = `interview/${userId}/${projectId}/${characterId}`;
	let interview = interviews.get(key);
	if (!interview) {
		interview = new Interview(projectId, characterId, key);
		interviews.set(key, interview);
	}
	return interview;
}
