import { useSyncExternalStore } from "react";
import { api } from "../../../lib/api";
import { failureFor } from "../failures";

export interface DeskJobsState {
	// Items being described or transcribed one by one.
	working: ReadonlySet<string>;
	// Describing a whole board: how many are done of how many.
	all: { done: number; total: number } | null;
	// Stop was pressed and the image being described is being cancelled.
	stopping: boolean;
	// One line for the board bar once something finished or failed, until it is dismissed.
	message: string | null;
}

function plural(count: number, one: string, many: string): string {
	return `${count} ${count === 1 ? one : many}`;
}

// What the Reader is doing on one board, for the board bar and the selection actions. The work
// carries on if the board's view changes between Free and Document.
export class DeskJobs {
	private state: DeskJobsState = {
		working: new Set(),
		all: null,
		stopping: false,
		message: null,
	};
	private readonly listeners = new Set<() => void>();
	// Cancels the request for the image being described in Describe all.
	private current: AbortController | null = null;

	constructor(
		private readonly projectId: string,
		private readonly boardId: string,
	) {}

	getState = (): DeskJobsState => this.state;

	subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};

	private set(patch: Partial<DeskJobsState>) {
		this.state = { ...this.state, ...patch };
		for (const listener of this.listeners) listener();
	}

	private mark(itemId: string, working: boolean) {
		const next = new Set(this.state.working);
		if (working) next.add(itemId);
		else next.delete(itemId);
		this.set({ working: next });
	}

	private async one(itemId: string, run: () => Promise<unknown>) {
		if (this.state.working.has(itemId)) return;
		this.mark(itemId, true);
		this.set({ message: null });
		try {
			await run();
		} catch (error) {
			this.set({ message: failureFor(error).sentence });
		} finally {
			this.mark(itemId, false);
		}
	}

	// The description arrives through the board document, like any other change.
	describe(itemId: string): Promise<void> {
		return this.one(itemId, () =>
			api.reader.describe(this.projectId, this.boardId, itemId),
		);
	}

	// The server adds the transcript card and its arrow to the board document.
	transcribe(itemId: string): Promise<void> {
		return this.one(itemId, () =>
			api.reader.transcribe(this.projectId, this.boardId, itemId),
		);
	}

	async describeAll(itemIds: string[]): Promise<void> {
		if (this.state.all || itemIds.length === 0) return;
		const total = itemIds.length;
		this.set({ all: { done: 0, total }, stopping: false, message: null });
		let done = 0;
		for (const itemId of itemIds) {
			if (this.state.stopping) break;
			this.mark(itemId, true);
			this.current = new AbortController();
			try {
				await api.reader.describe(
					this.projectId,
					this.boardId,
					itemId,
					this.current.signal,
				);
			} catch (error) {
				this.mark(itemId, false);
				if (this.state.stopping) break;
				this.set({
					all: null,
					stopping: false,
					message: `${failureFor(error).sentence} Described ${done} of ${total}.`,
				});
				return;
			}
			this.mark(itemId, false);
			done++;
			this.set({ all: { done, total } });
		}
		this.current = null;
		this.set({
			all: null,
			stopping: false,
			message:
				done < total
					? `Stopped after describing ${done} of ${total}.`
					: `Described ${plural(total, "image", "images")}.`,
		});
	}

	stop() {
		if (!this.state.all) return;
		this.set({ stopping: true });
		this.current?.abort();
	}

	dismiss() {
		this.set({ message: null });
	}
}

const jobs = new Map<string, DeskJobs>();

export function deskJobsFor(projectId: string, boardId: string): DeskJobs {
	const key = `${projectId}/${boardId}`;
	let found = jobs.get(key);
	if (!found) {
		found = new DeskJobs(projectId, boardId);
		jobs.set(key, found);
	}
	return found;
}

export function useDeskJobs(projectId: string, boardId: string) {
	const found = deskJobsFor(projectId, boardId);
	return {
		jobs: found,
		...useSyncExternalStore(found.subscribe, found.getState),
	};
}
