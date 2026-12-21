import { linesPdfCannotDraw } from "@scene/script";
import type { ReaderRef } from "@scene/shared";
import { boardDocName } from "@scene/shared";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import {
	type MouseEvent,
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { Button } from "../../../components/Button";
import { Dialog } from "../../../components/Dialog";
import {
	Menu,
	MenuContent,
	MenuItem,
	MenuTrigger,
} from "../../../components/Menu";
import { useToast } from "../../../components/toast";
import { api } from "../../../lib/api";
import { useCollabDoc } from "../../../lib/collab";
import { queryKeys } from "../../../lib/query-keys";
import { useTheme } from "../../../lib/theme";
import { freeSpot } from "../../characters/assign";
import { createBoardStore } from "../../desk/store";
import { usePageState } from "../../page/context";
import { download, fileBase } from "../../page/io";
import { useWhitePage } from "../../page/sheet";
import {
	type UnprintableLines,
	UnprintableNotice,
} from "../../page/unprintable";
import { useProject } from "../../projects/ProjectContext";
import type { Segment } from "../ask/conversation";
import { ReaderLabel, ReferenceChip, readLine } from "../ask/Exchanges";
import { followScriptRef } from "../ask/references";
import { noteHeight } from "../interview/keep";
import { type CoverageReport, CoverageRun } from "./coverage";
import { coverageLines, coveragePdf } from "./pdf";
import { coverageCardText, coverageMarkdown, SECTION_TITLES } from "./report";

const CARD_WIDTH = 320;

// Opens the chosen board in the background, adds the report to it as a card clear of
// everything else, and lets the board go.
function PinToBoard({
	boardId,
	text,
	onDone,
}: {
	boardId: string;
	text: string;
	onDone: () => void;
}) {
	const collab = useCollabDoc(boardDocName(boardId), { presence: false });
	const store = useMemo(() => createBoardStore(collab.doc), [collab.doc]);
	const synced = collab.status === "saved" || collab.status === "saving";
	const done = useRef(false);
	useEffect(() => {
		if (!synced || done.current) return;
		done.current = true;
		const size = { w: CARD_WIDTH, h: noteHeight(text, CARD_WIDTH) };
		const spot = freeSpot(store.getItems(), size);
		store.add({ type: "text", ...spot, ...size, text, source: "coverage" });
		onDone();
	}, [synced, store, text, onDone]);
	return null;
}

function Words({
	segments,
	onFollow,
}: {
	segments: Segment[];
	onFollow: (reference: ReaderRef, event: MouseEvent) => void;
}) {
	return segments.map((segment, index) =>
		segment.type === "text" ? (
			segment.text
		) : (
			// The chip goes to its line; the dialog closes on the way.
			<span
				// biome-ignore lint/suspicious/noArrayIndexKey: references have no id of their own
				key={index}
				onClickCapture={(event) => onFollow(segment.ref, event)}
			>
				<ReferenceChip reference={segment.ref} />
			</span>
		),
	);
}

// The coverage report, written into a sheet of paper as it arrives. Nothing is kept unless the
// writer downloads it or pins it to a board.
export function CoverageDialog({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { project } = useProject();
	const { editor, doc } = usePageState();
	const toast = useToast();
	const dark = useTheme().resolved === "dark";
	const [whitePage] = useWhitePage();
	const [run] = useState(() => new CoverageRun(project.id));
	const state = useSyncExternalStore(run.subscribe, run.getState);
	const [pinning, setPinning] = useState<{ id: string; name: string } | null>(
		null,
	);
	const [pinned, setPinned] = useState<string | null>(null);
	const [unprintable, setUnprintable] = useState<UnprintableLines | null>(null);
	const following = useRef<ReaderRef | null>(null);
	const downloadButton = useRef<HTMLButtonElement>(null);
	const boards = useQuery({
		queryKey: queryKeys.boards(project.id),
		queryFn: () => api.boards.list(project.id),
		enabled: open,
	});

	useEffect(() => {
		if (open) {
			setPinned(null);
			run.start();
		} else run.stop();
	}, [open, run]);

	// A script reference followed from the sheet is shown once the dialog has closed and handed
	// focus back, so the page keeps it.
	useEffect(() => {
		const reference = following.current;
		if (open || !reference || reference.kind !== "script") return;
		following.current = null;
		const go = () => {
			if (editor && doc)
				followScriptRef(editor, doc, reference.anchor, reference.quote);
		};
		// The dialog hands focus back to what opened it a moment after it closes.
		const timer = setTimeout(go, 250);
		const onFocus = () => {
			clearTimeout(timer);
			setTimeout(go, 0);
		};
		document.addEventListener("focusin", onFocus, { once: true });
		return () => {
			clearTimeout(timer);
			document.removeEventListener("focusin", onFocus);
		};
	}, [open, editor, doc]);

	const running = state.status === "reading" || state.status === "writing";
	const finished = !running;
	const report: CoverageReport = {
		title: project.name,
		read: state.read,
		sections: state.sections,
	};
	const hasReport = state.sections.length > 0;

	// Once the report is written (or stopped), focus goes to Download unless the writer has put
	// it somewhere in the report.
	useEffect(() => {
		if (running) return;
		const active = document.activeElement;
		if (
			!active ||
			active === document.body ||
			active.getAttribute("role") === "dialog"
		)
			downloadButton.current?.focus();
	}, [running]);

	function follow(reference: ReaderRef, event: MouseEvent) {
		const target = event.target as Element;
		if (target.closest('[aria-disabled="true"]')) return;
		if (reference.kind === "script" && editor && doc) {
			event.stopPropagation();
			following.current = reference;
		}
		onOpenChange(false);
	}

	async function downloadPdf() {
		const lines = await linesPdfCannotDraw(coverageLines(report));
		if (lines.length > 0) setUnprintable(lines);
		else await makePdf();
	}

	async function makePdf() {
		try {
			const bytes = await coveragePdf(report);
			download(
				bytes as Uint8Array<ArrayBuffer>,
				"application/pdf",
				`${fileBase(project.name)} coverage.pdf`,
			);
		} catch {
			toast("Could not make the PDF. Try again.", "error");
		}
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange} title="Coverage" size="lg">
			{state.nothing ? (
				<p className="text-body text-ink">{state.nothing}</p>
			) : (
				<div className="flex flex-col gap-3">
					<div
						className="script-sheet"
						data-white-page={dark && whitePage ? "" : undefined}
					>
						<article
							aria-label="Coverage report"
							className="flex flex-col gap-6 rounded-page bg-page px-12 py-10 text-ink shadow-page"
						>
							<h3 className="font-script text-script font-bold text-ink">
								{project.name.toUpperCase()}
							</h3>
							{state.status === "reading" ? (
								<p>
									<ReaderLabel reading />
								</p>
							) : null}
							{state.sections.map((section) => (
								<section key={section.name} className="flex flex-col gap-2">
									<h4 className="text-title text-ink">
										{SECTION_TITLES[section.name]}
									</h4>
									<p className="text-body break-words whitespace-pre-line text-ink">
										<Words segments={section.segments} onFollow={follow} />
									</p>
								</section>
							))}
							{state.failure ? (
								<div className="flex flex-col items-start gap-1">
									<p className="text-body text-ink">{state.failure.sentence}</p>
									{state.failure.retry ? (
										<Button
											variant="ghost"
											size="sm"
											className="-ml-2.5"
											onClick={() => run.start()}
										>
											Try again
										</Button>
									) : null}
								</div>
							) : null}
						</article>
					</div>
					{state.read && finished && !state.failure ? (
						<p className="text-small text-muted">{readLine(state.read)}</p>
					) : null}
					<p role="status" className="sr-only">
						{state.status === "reading"
							? "The Reader is reading."
							: state.status === "done"
								? "The coverage is written."
								: ""}
					</p>
					{unprintable ? (
						<div role="alert">
							<UnprintableNotice
								lines={unprintable}
								onCancel={() => setUnprintable(null)}
								onExport={() => {
									setUnprintable(null);
									void makePdf();
								}}
							/>
						</div>
					) : null}
					<div className="mt-1 flex items-center justify-end gap-2">
						<p role="status" className="mr-auto text-small text-ink-2">
							{pinned ? `Pinned to ${pinned}.` : ""}
						</p>
						{running ? (
							<Button onClick={() => run.stop()}>Stop</Button>
						) : hasReport ? (
							<>
								<Menu>
									<MenuTrigger asChild>
										<Button ref={downloadButton}>
											Download
											<ChevronDown
												aria-hidden
												size={14}
												strokeWidth={1.5}
												className="-mr-1 text-muted"
											/>
										</Button>
									</MenuTrigger>
									<MenuContent className="min-w-40">
										<MenuItem onSelect={() => void downloadPdf()}>PDF</MenuItem>
										<MenuItem
											onSelect={() =>
												download(
													coverageMarkdown(report),
													"text/markdown;charset=utf-8",
													`${fileBase(project.name)} coverage.md`,
												)
											}
										>
											Markdown
										</MenuItem>
									</MenuContent>
								</Menu>
								<Menu>
									<MenuTrigger asChild>
										<Button>
											Pin to a board
											<ChevronDown
												aria-hidden
												size={14}
												strokeWidth={1.5}
												className="-mr-1 text-muted"
											/>
										</Button>
									</MenuTrigger>
									<MenuContent className="min-w-48">
										{[...(boards.data ?? [])]
											.sort((a, b) => a.position - b.position)
											.map((board) => (
												<MenuItem
													key={board.id}
													onSelect={() =>
														setPinning(
															(current) =>
																current ?? { id: board.id, name: board.name },
														)
													}
												>
													{board.name}
												</MenuItem>
											))}
									</MenuContent>
								</Menu>
							</>
						) : null}
					</div>
				</div>
			)}
			{pinning ? (
				<PinToBoard
					boardId={pinning.id}
					text={coverageCardText(report)}
					onDone={() => {
						setPinned(pinning.name);
						setPinning(null);
					}}
				/>
			) : null}
		</Dialog>
	);
}
