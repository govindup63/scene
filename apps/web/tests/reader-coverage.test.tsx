import { randomUUID } from "node:crypto";
import type { ProjectReaderState, Role } from "@scene/shared";
import { QueryClient } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PDFDocument } from "pdf-lib";
import { MemoryRouter } from "react-router";
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	onTestFinished,
	vi,
} from "vitest";
import * as Y from "yjs";
import { createBoardStore } from "../src/features/desk/store";
import { ExportMenu } from "../src/features/page/io";
import { ProjectProvider } from "../src/features/projects/ProjectContext";
import {
	type CoverageReport,
	CoverageRun,
} from "../src/features/reader/coverage/coverage";
import { coveragePdf, proseLines } from "../src/features/reader/coverage/pdf";
import { coverageMarkdown } from "../src/features/reader/coverage/report";
import { Providers } from "../src/providers";
import { mockFetch, signedIn } from "./helpers";
import { on, project } from "./reader-harness";
import {
	doneEvent,
	type LiveStream,
	liveStream,
	memoryStorage,
	readEvent,
} from "./reader-helpers";

const docs = new Map<string, Y.Doc>();

function boardDoc(name: string) {
	let doc = docs.get(name);
	if (!doc) {
		doc = new Y.Doc();
		docs.set(name, doc);
	}
	return doc;
}

vi.mock("../src/lib/collab", () => ({
	useCollabDoc: (name: string) => ({
		doc: boardDoc(name),
		provider: {},
		status: "saved",
		ready: true,
		deniedReason: null,
	}),
	userColor: () => "#000000",
}));

beforeEach(() => {
	docs.clear();
	vi.stubGlobal("localStorage", memoryStorage());
});

afterEach(() => {
	vi.unstubAllGlobals();
});

const sceneOne = {
	kind: "script" as const,
	anchor: { item: { client: 1, clock: 0 }, assoc: 0 },
	sceneNumber: 1,
	label: "Sc. 1",
};

// Every coverage request gets a stream the test writes to; everything else goes to `routes`.
function covering(routes: Parameters<typeof mockFetch>[0]) {
	const fallback = mockFetch(routes);
	const calls: { signal: AbortSignal; stream: LiveStream }[] = [];
	const fetchMock = vi.fn(
		async (input: RequestInfo | URL, init?: RequestInit) => {
			if (!String(input).endsWith("/reader/coverage"))
				return fallback(input, init);
			const stream = liveStream();
			calls.push({ signal: init?.signal as AbortSignal, stream });
			return new Response(stream.body, {
				headers: { "content-type": "text/event-stream" },
			});
		},
	);
	vi.stubGlobal("fetch", fetchMock);
	return calls;
}

function writeReport(stream: LiveStream) {
	stream.send(readEvent);
	stream.send({ type: "section", name: "logline" });
	stream.send({ type: "text", delta: "A story that opens in " });
	stream.send({ type: "ref", ref: sceneOne });
	finishReport(stream);
}

// Everything after the logline's reference.
function finishReport(stream: LiveStream) {
	stream.send({ type: "text", delta: "." });
	stream.send({ type: "section", name: "synopsis" });
	stream.send({ type: "text", delta: "Meera finds a key." });
	stream.send({ type: "section", name: "works" });
	stream.send({ type: "text", delta: "The drawer." });
	stream.send({ type: "section", name: "needs_work" });
	stream.send({ type: "text", delta: "The middle." });
	stream.send({ type: "section", name: "questions" });
	stream.send({ type: "text", delta: "Who took the key?" });
	stream.send(doneEvent);
}

const report: CoverageReport = {
	title: "Monsoon",
	read: {
		pages: 3,
		scenes: 3,
		boards: 0,
		images: 0,
		transcripts: 0,
		left_out: null,
	},
	sections: [
		{
			name: "logline",
			segments: [
				{ type: "text", text: "A story that opens in " },
				{ type: "ref", ref: sceneOne },
				{ type: "text", text: "." },
			],
		},
		{
			name: "synopsis",
			segments: [{ type: "text", text: "Meera finds a key." }],
		},
		{ name: "works", segments: [{ type: "text", text: "The drawer." }] },
		{ name: "needs_work", segments: [{ type: "text", text: "The middle." }] },
		{
			name: "questions",
			segments: [{ type: "text", text: "Who took the key?" }],
		},
	],
};

describe("a coverage run", () => {
	it("fills the sections in order, with references in place", async () => {
		const calls = covering({});
		const run = new CoverageRun(`p-${randomUUID()}`);
		run.start();
		await waitFor(() => expect(calls).toHaveLength(1));
		expect(run.getState().status).toBe("reading");
		writeReport(calls[0]?.stream as LiveStream);
		await waitFor(() => expect(run.getState().status).toBe("done"));
		const state = run.getState();
		expect(state.sections.map((section) => section.name)).toEqual([
			"logline",
			"synopsis",
			"works",
			"needs_work",
			"questions",
		]);
		expect(state.sections[0]?.segments).toEqual(report.sections[0]?.segments);
		expect(state.read?.pages).toBe(112);
	});

	it("stops when asked, keeping what was written", async () => {
		const calls = covering({});
		const run = new CoverageRun(`p-${randomUUID()}`);
		run.start();
		await waitFor(() => expect(calls).toHaveLength(1));
		calls[0]?.stream.send(readEvent);
		calls[0]?.stream.send({ type: "section", name: "logline" });
		calls[0]?.stream.send({ type: "text", delta: "A story" });
		await waitFor(() => expect(run.getState().status).toBe("writing"));
		run.stop();
		expect(calls[0]?.signal.aborted).toBe(true);
		expect(run.getState().status).toBe("stopped");
		expect(run.getState().sections).toHaveLength(1);
	});

	it("gives the server's sentence for a script too short to cover", async () => {
		const calls = covering({});
		const run = new CoverageRun(`p-${randomUUID()}`);
		run.start();
		await waitFor(() => expect(calls).toHaveLength(1));
		calls[0]?.stream.send({
			type: "error",
			code: "reader_nothing_to_read",
			message:
				"The script is under a page long, so there is not enough to cover yet.",
		});
		await waitFor(() =>
			expect(run.getState().nothing).toBe(
				"The script is under a page long, so there is not enough to cover yet.",
			),
		);
	});
});

describe("downloads", () => {
	it("writes Markdown with the title, the five headings, references as their labels, and what was read", () => {
		const markdown = coverageMarkdown(report);
		expect(markdown).toBe(
			[
				"# MONSOON",
				"",
				"Coverage by the Reader",
				"",
				"## Logline",
				"",
				"A story that opens in Sc. 1.",
				"",
				"## Synopsis",
				"",
				"Meera finds a key.",
				"",
				"## What works",
				"",
				"The drawer.",
				"",
				"## What needs work",
				"",
				"The middle.",
				"",
				"## Questions",
				"",
				"Who took the key?",
				"",
				"Read the script, 3 pages",
				"",
			].join("\n"),
		);
	});

	it("wraps prose at the script's sixty columns", () => {
		const lines = proseLines(
			"The brass key lies under the spoons in the kitchen drawer, where nobody looks until the very end.",
			60,
		);
		expect(lines.every((line) => line.length <= 60)).toBe(true);
		expect(lines.join(" ")).toBe(
			"The brass key lies under the spoons in the kitchen drawer, where nobody looks until the very end.",
		);
	});

	it("makes a PDF named for the project", async () => {
		const bytes = await coveragePdf(report);
		const pdf = await PDFDocument.load(bytes);
		expect(pdf.getTitle()).toBe("Monsoon: coverage");
		expect(pdf.getPageCount()).toBe(1);
	});
});

function renderExport({
	reader = on,
	role = "editor",
}: {
	reader?: ProjectReaderState;
	role?: Role;
} = {}) {
	const id = `p-${randomUUID()}`;
	const calls = covering({
		...signedIn,
		[`GET /api/projects/${id}/reader`]: { body: reader },
		[`GET /api/projects/${id}/boards`]: {
			body: {
				boards: [
					{ id: "b1", name: "Desk", position: 0 },
					{ id: "b2", name: "Mood", position: 1 },
				],
			},
		},
	});
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	render(
		<MemoryRouter initialEntries={[`/p/${id}/desk/b1`]}>
			<Providers queryClient={queryClient}>
				<ProjectProvider project={project(id)} role={role} userId="u1">
					<ExportMenu />
				</ProjectProvider>
			</Providers>
		</MemoryRouter>,
	);
	return { id, calls };
}

async function openCoverage() {
	const user = userEvent.setup();
	await user.click(await screen.findByRole("button", { name: /Export/ }));
	await user.click(await screen.findByRole("menuitem", { name: "Coverage" }));
	return { user, dialog: await screen.findByRole("dialog") };
}

describe("coverage from the Export menu", () => {
	it("is offered with the glasses only when the Reader is on and the person can use it", async () => {
		renderExport({ reader: { ...on, canUse: false }, role: "viewer" });
		const user = userEvent.setup();
		await user.click(await screen.findByRole("button", { name: /Export/ }));
		await screen.findByRole("menuitem", { name: "Export PDF" });
		expect(screen.queryByRole("menuitem", { name: "Coverage" })).toBeNull();
	});

	it("fills the sheet as the sections arrive, after one Reading state, and says what was read", async () => {
		const { calls } = renderExport();
		const { dialog } = await openCoverage();
		await waitFor(() => expect(calls).toHaveLength(1));
		const sheet = within(dialog).getByRole("article", {
			name: "Coverage report",
		});
		expect(within(sheet).getByText("MONSOON")).toHaveClass("font-script");
		expect(within(sheet).getByText("Reading")).toBeInTheDocument();
		expect(
			within(dialog).getByRole("button", { name: "Stop" }),
		).toBeInTheDocument();
		const stream = calls[0]?.stream as LiveStream;
		stream.send(readEvent);
		stream.send({ type: "section", name: "logline" });
		stream.send({ type: "text", delta: "A story that opens in " });
		stream.send({ type: "ref", ref: sceneOne });
		expect(
			await within(sheet).findByRole("heading", { name: "Logline" }),
		).toHaveClass("text-title");
		expect(within(sheet).queryByText("Reading")).toBeNull();
		expect(
			within(sheet).getByRole("button", { name: "Sc. 1" }),
		).toBeInTheDocument();
		finishReport(stream);
		expect(
			await within(sheet).findByRole("heading", { name: "Questions" }),
		).toBeInTheDocument();
		expect(
			within(sheet)
				.getAllByRole("heading", { level: 4 })
				.map((heading) => heading.textContent),
		).toEqual([
			"Logline",
			"Synopsis",
			"What works",
			"What needs work",
			"Questions",
		]);
		expect(
			await within(dialog).findByText(
				"Read the script, 112 pages, and 3 boards",
			),
		).toBeInTheDocument();
		expect(within(dialog).queryByRole("button", { name: "Stop" })).toBeNull();
	});

	it("says which lines Courier cannot draw before making the PDF", async () => {
		const { calls } = renderExport();
		const { user, dialog } = await openCoverage();
		await waitFor(() => expect(calls).toHaveLength(1));
		const stream = calls[0]?.stream as LiveStream;
		stream.send(readEvent);
		stream.send({ type: "section", name: "logline" });
		stream.send({ type: "text", delta: "राम दरवाज़ा खोलता है।" });
		finishReport(stream);
		await user.click(
			await within(dialog).findByRole("button", { name: /Download/ }),
		);
		await user.click(await screen.findByRole("menuitem", { name: "PDF" }));
		const notice = await within(dialog).findByRole("alert");
		expect(notice).toHaveTextContent("covers Latin text only");
		expect(notice).toHaveTextContent("राम दरवाज़ा खोलता है।.");
		expect(notice).not.toHaveTextContent("Meera finds a key.");
		await user.click(within(notice).getByRole("button", { name: "Cancel" }));
		expect(within(dialog).queryByRole("alert")).toBeNull();
	});

	it("shows the server's sentence for a script too short to cover", async () => {
		const { calls } = renderExport();
		const { dialog } = await openCoverage();
		await waitFor(() => expect(calls).toHaveLength(1));
		calls[0]?.stream.send({
			type: "error",
			code: "reader_nothing_to_read",
			message:
				"The script is under a page long, so there is not enough to cover yet.",
		});
		expect(
			await within(dialog).findByText(
				"The script is under a page long, so there is not enough to cover yet.",
			),
		).toBeInTheDocument();
		expect(within(dialog).queryByRole("article")).toBeNull();
	});

	it("downloads the report as Markdown", async () => {
		const blobs: Blob[] = [];
		const created = URL.createObjectURL;
		const revoked = URL.revokeObjectURL;
		URL.createObjectURL = (blob: Blob) => {
			blobs.push(blob);
			return "blob:coverage";
		};
		URL.revokeObjectURL = () => {};
		onTestFinished(() => {
			URL.createObjectURL = created;
			URL.revokeObjectURL = revoked;
		});
		const { calls } = renderExport();
		const { dialog, user } = await openCoverage();
		await waitFor(() => expect(calls).toHaveLength(1));
		writeReport(calls[0]?.stream as LiveStream);
		await user.click(
			await within(dialog).findByRole("button", { name: "Download" }),
		);
		await user.click(await screen.findByRole("menuitem", { name: "Markdown" }));
		await waitFor(() => expect(blobs).toHaveLength(1));
		const text = await blobs[0]?.text();
		expect(text).toContain("# MONSOON");
		expect(text).toContain("## What needs work");
		expect(text).toContain("A story that opens in Sc. 1.");
	});

	it("pins the report to the board the writer chooses, as a card marked as coverage", async () => {
		const { calls } = renderExport();
		const { dialog, user } = await openCoverage();
		await waitFor(() => expect(calls).toHaveLength(1));
		writeReport(calls[0]?.stream as LiveStream);
		await user.click(
			await within(dialog).findByRole("button", { name: "Pin to a board" }),
		);
		await user.click(await screen.findByRole("menuitem", { name: "Mood" }));
		const store = createBoardStore(boardDoc("board.b2"));
		await waitFor(() =>
			expect(
				store
					.getItems()
					.find((item) => item.type === "text" && item.source === "coverage"),
			).toBeDefined(),
		);
		const card = store.getItems()[0];
		expect(card?.type === "text" && card.text.toString()).toContain(
			"What works",
		);
		expect(await screen.findByText("Pinned to Mood.")).toBeInTheDocument();
		expect(createBoardStore(boardDoc("board.b1")).getItems()).toEqual([]);
	});
});
