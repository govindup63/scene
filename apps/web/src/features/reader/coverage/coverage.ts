import type { CoverageSection, ReaderRef, ReadSummary } from "@scene/shared";
import { api } from "../../../lib/api";
import type { Segment } from "../ask/conversation";
import {
	type Failure,
	failureFor,
	failureForCode,
	isOnline,
	OFFLINE,
} from "../failures";

export interface CoverageSectionState {
	name: CoverageSection;
	segments: Segment[];
}

// A finished report, as the downloads and the pinned card read it.
export interface CoverageReport {
	title: string;
	read: ReadSummary | null;
	sections: CoverageSectionState[];
}

export interface CoverageState {
	// `reading` is before the first words arrive.
	status: "reading" | "writing" | "done" | "stopped" | "failed";
	read: ReadSummary | null;
	sections: CoverageSectionState[];
	failure: Failure | null;
	// The server's sentence when the script is too short to cover.
	nothing: string | null;
}

function appendText(segments: Segment[], text: string): Segment[] {
	const previous = segments.at(-1);
	if (previous?.type === "text")
		return [
			...segments.slice(0, -1),
			{ type: "text", text: previous.text + text },
		];
	return [...segments, { type: "text", text }];
}

const START: CoverageState = {
	status: "reading",
	read: null,
	sections: [],
	failure: null,
	nothing: null,
};

// One coverage report being written. Nothing about it is kept: closing the dialog stops it and
// lets it go, unless the writer downloaded or pinned it first.
export class CoverageRun {
	private state: CoverageState = START;
	private readonly listeners = new Set<() => void>();
	private controller: AbortController | null = null;

	constructor(private readonly projectId: string) {}

	getState = (): CoverageState => this.state;

	subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};

	private set(patch: Partial<CoverageState>) {
		this.state = { ...this.state, ...patch };
		for (const listener of this.listeners) listener();
	}

	private changeLast(change: (section: CoverageSectionState) => Segment[]) {
		const last = this.state.sections.at(-1);
		if (!last) return;
		this.set({
			status: "writing",
			sections: [
				...this.state.sections.slice(0, -1),
				{ ...last, segments: change(last) },
			],
		});
	}

	private text(delta: string) {
		this.changeLast((section) => appendText(section.segments, delta));
	}

	private ref(ref: ReaderRef) {
		this.changeLast((section) => [...section.segments, { type: "ref", ref }]);
	}

	start() {
		this.stop();
		this.set(START);
		void this.run();
	}

	stop() {
		const controller = this.controller;
		if (!controller) return;
		this.controller = null;
		controller.abort();
		this.set({ status: "stopped" });
	}

	private finish(status: CoverageState["status"], failure: Failure | null) {
		this.controller = null;
		this.set({ status, failure });
	}

	private async run() {
		if (!isOnline()) {
			this.finish("failed", OFFLINE);
			return;
		}
		const controller = new AbortController();
		this.controller = controller;
		try {
			for await (const event of api.reader.coverage(
				this.projectId,
				controller.signal,
			)) {
				if (this.controller !== controller) return;
				if (event.type === "read") {
					const { type: _, ...read } = event;
					this.set({ read });
				} else if (event.type === "section") {
					this.set({
						status: "writing",
						sections: [
							...this.state.sections,
							{ name: event.name, segments: [] },
						],
					});
				} else if (event.type === "text") {
					this.text(event.delta);
				} else if (event.type === "ref") {
					this.ref(event.ref);
				} else if (event.type === "done") {
					this.finish("done", null);
				} else if (event.type === "error") {
					if (event.code === "reader_nothing_to_read")
						this.set({ nothing: event.message });
					this.finish("failed", failureForCode(event.code, event.message));
				}
			}
		} catch (error) {
			if (this.controller !== controller) return;
			this.finish("failed", failureFor(error));
		}
	}
}
