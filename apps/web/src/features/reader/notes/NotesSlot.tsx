import type { NoteStatus, NotesRequest, NotesResponse } from "@scene/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Editor } from "@tiptap/core";
import {
	useEffect,
	useId,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { Link } from "react-router";
import type * as Y from "yjs";
import { Button } from "../../../components/Button";
import { api, isApiError } from "../../../lib/api";
import { writeMarginOpen } from "../../characters/margin";
import { usePageState } from "../../page/context";
import { useProject } from "../../projects/ProjectContext";
import { exactTime, relativeTime } from "../../projects/relative-time";
import { ReaderLabel, readLine } from "../ask/Exchanges";
import { citeLine } from "../ask/references";
import { type Failure, failureFor } from "../failures";
import { cursorAt, writePanelTab } from "../script";
import { readerKeys, useOnline, useProjectReader } from "../state";
import {
	groupNotes,
	KIND_LABELS,
	type NoteView,
	selectNote,
	setNoteStatus,
	takeNoteFocus,
	useNotes,
	useSelectedNote,
	useSelectionCount,
} from "./notes";

type Reading =
	| { status: "idle" }
	| { status: "reading"; scope: NotesRequest["scope"] }
	| { status: "done"; result: NotesResponse }
	| { status: "failed"; scope: NotesRequest["scope"]; failure: Failure };

// The last request for notes in each project, kept while the panel switches tabs or closes.
const readings = new Map<string, Reading>();
const readingListeners = new Set<() => void>();
const IDLE: Reading = { status: "idle" };

function setReading(projectId: string, reading: Reading) {
	readings.set(projectId, reading);
	for (const listener of readingListeners) listener();
}

function useReading(projectId: string): Reading {
	return useSyncExternalStore(
		(listener) => {
			readingListeners.add(listener);
			return () => readingListeners.delete(listener);
		},
		() => readings.get(projectId) ?? IDLE,
	);
}

// A request the server refused as it stands (the cursor is not in a scene) says so as it is.
function notesFailure(error: unknown): Failure {
	if (isApiError(error) && error.status === 400)
		return { sentence: error.message, retry: false };
	return failureFor(error);
}

function made(created: number): string {
	if (created === 0) return "No new notes";
	return created === 1 ? "1 new note" : `${created} new notes`;
}

function ReadButtons({
	projectId,
	editor,
	doc,
	reading,
}: {
	projectId: string;
	editor: Editor;
	doc: Y.Doc;
	reading: Reading;
}) {
	const queryClient = useQueryClient();
	const busy = reading.status === "reading";
	const online = useOnline();
	async function read(scope: NotesRequest["scope"]) {
		if (busy) return;
		setReading(projectId, { status: "reading", scope });
		const at = cursorAt(editor, doc);
		try {
			const result = await api.reader.notes(
				projectId,
				at ? { scope, at } : { scope },
			);
			setReading(projectId, { status: "done", result });
		} catch (error) {
			const failure = notesFailure(error);
			setReading(projectId, { status: "failed", scope, failure });
			if (failure.stale)
				queryClient.invalidateQueries({
					queryKey: readerKeys.project(projectId),
				});
		}
	}
	return (
		<>
			<div className="flex flex-wrap gap-2 px-4 pt-4">
				<Button
					variant="primary"
					size="sm"
					disabled={busy || !online}
					onClick={() => read("scene")}
				>
					Read this scene
				</Button>
				<Button
					variant="secondary"
					size="sm"
					disabled={busy || !online}
					onClick={() => read("script")}
				>
					Read the script
				</Button>
			</div>
			<div role="status" className="px-4 empty:hidden">
				{reading.status === "reading" ? (
					<p className="pt-3">
						<ReaderLabel reading />
					</p>
				) : null}
				{reading.status === "done" ? (
					<>
						<p className="pt-3 text-small text-muted">
							{made(reading.result.created)}. {readLine(reading.result.read)}.
						</p>
						{reading.result.read.left_out ? (
							<p className="pt-1 text-body text-ink">
								{reading.result.read.left_out}
							</p>
						) : null}
					</>
				) : null}
				{reading.status === "failed" ? (
					<div className="flex flex-col items-start gap-1 pt-3">
						<p className="text-body text-ink">{reading.failure.sentence}</p>
						{reading.failure.retry ? (
							<Button
								variant="ghost"
								size="sm"
								className="-ml-2.5"
								onClick={() => read(reading.scope)}
							>
								Try again
							</Button>
						) : null}
					</div>
				) : null}
			</div>
		</>
	);
}

const STATUS_WORDS: Record<NoteStatus, string> = {
	open: "Open",
	resolved: "Resolved",
	dismissed: "Dismissed",
};

function NoteCard({
	note,
	selected,
	canChange,
	onChoose,
	onStatus,
}: {
	note: NoteView;
	selected: boolean;
	canChange: boolean;
	onChoose: (note: NoteView) => void;
	onStatus: (note: NoteView, status: NoteStatus) => void;
}) {
	const textId = useId();
	const open = note.status === "open";
	const detached = note.index === null;
	let surface = open ? "bg-raised shadow-raised" : "bg-surface";
	if (selected) surface = "bg-mark-tint shadow-raised";
	return (
		<article
			aria-labelledby={textId}
			aria-current={selected ? "true" : undefined}
			data-note-id={note.id}
			data-status={note.status}
			className={`relative overflow-hidden rounded-card border border-rule ${surface}`}
		>
			<span
				aria-hidden
				className={`absolute inset-y-0 left-0 w-[3px] ${open ? "bg-pencil" : "bg-rule-strong"}`}
			/>
			<button
				type="button"
				aria-disabled={detached || undefined}
				onClick={() => onChoose(note)}
				className={`note-choose flex w-full flex-col items-start gap-1 rounded-card py-2.5 pr-3 pl-4 text-left ${detached ? "cursor-default" : "hover:bg-ink/4"}`}
			>
				<span className="text-small text-muted">{KIND_LABELS[note.kind]}</span>
				<span
					id={textId}
					className={`text-body break-words ${open ? "text-ink" : "text-ink-2"}`}
				>
					{note.text}
				</span>
				<span className="line-clamp-2 font-script text-small break-words text-ink-2">
					{note.quote}
				</span>
				{detached ? (
					<span className="text-small text-muted">
						The line this was about is gone
					</span>
				) : null}
			</button>
			<div className="flex min-h-8 items-center gap-1 pr-3 pb-1.5 pl-2">
				{open && canChange ? (
					<>
						<Button
							variant="ghost"
							size="sm"
							onClick={() => onStatus(note, "resolved")}
						>
							Resolve
						</Button>
						<Button
							variant="ghost"
							size="sm"
							onClick={() => onStatus(note, "dismissed")}
						>
							Dismiss
						</Button>
					</>
				) : null}
				{open ? null : (
					<>
						<span className="pl-2 text-small text-muted">
							{STATUS_WORDS[note.status]}
						</span>
						{canChange ? (
							<Button
								variant="ghost"
								size="sm"
								onClick={() => onStatus(note, "open")}
							>
								Reopen
							</Button>
						) : null}
					</>
				)}
				<span
					className="ml-auto min-w-0 truncate pl-2 text-small text-muted"
					title={`Asked by ${note.askedBy.name}, ${exactTime(note.createdAt)}`}
				>
					{note.askedBy.name}, {relativeTime(note.createdAt)}
				</span>
			</div>
		</article>
	);
}

function GroupHeading({
	scene,
	heading,
	detached,
}: {
	scene: number | null;
	heading: string | null;
	detached: boolean;
}) {
	if (detached)
		return <h3 className="text-small text-muted">Lines that are gone</h3>;
	if (scene === null)
		return <h3 className="text-small text-muted">Before the first scene</h3>;
	return (
		<h3 className="flex min-w-0 gap-2 text-small text-ink">
			<span className="shrink-0 text-muted tabular-nums">{scene}</span>
			<span className="truncate font-script uppercase">
				{heading?.trim() || "Untitled scene"}
			</span>
		</h3>
	);
}

function cardIn(list: HTMLElement | null, id: string) {
	return (
		list?.querySelector<HTMLButtonElement>(
			`[data-note-id="${CSS.escape(id)}"] .note-choose`,
		) ?? null
	);
}

function NoteList({
	notes,
	canChange,
	editor,
	doc,
}: {
	notes: NoteView[];
	canChange: boolean;
	editor: Editor;
	doc: Y.Doc;
}) {
	const listRef = useRef<HTMLDivElement>(null);
	const [showClosed, setShowClosed] = useState(false);
	const [focusAfter, setFocusAfter] = useState<string | null>(null);
	const selected = useSelectedNote();
	const selections = useSelectionCount();
	const open = notes.filter((note) => note.status === "open");
	const closed = notes.filter((note) => note.status !== "open");
	const groups = groupNotes(open);

	const cardButton = (id: string) => cardIn(listRef.current, id);

	// A note chosen from its mark in the margin takes focus once its card is on screen, after
	// anything else the opening panel focuses. Choosing the same note again asks again.
	useEffect(() => {
		if (selections === 0 || !selected || !takeNoteFocus()) return;
		setTimeout(() => {
			const button = cardIn(listRef.current, selected);
			button?.focus({ preventScroll: true });
			button?.scrollIntoView?.({ block: "nearest" });
		});
	}, [selected, selections]);

	// After Resolve or Dismiss, focus goes to the next open note rather than being lost.
	useEffect(() => {
		if (!focusAfter) return;
		const target = cardButton(focusAfter);
		if (!target) return;
		setFocusAfter(null);
		target.focus();
	});

	function choose(note: NoteView) {
		if (note.index === null) return;
		selectNote(note.id);
		// The line is cited (the cursor goes there and the highlighter passes behind it) while
		// the keyboard stays with the note, so Resolve and Dismiss are one key away.
		citeLine(editor, doc, note.anchor, { focus: false, quote: note.quote });
		cardIn(listRef.current, note.id)?.focus({ preventScroll: true });
	}

	function changeStatus(note: NoteView, status: NoteStatus) {
		if (status !== "open") {
			const order = groups.flatMap((group) => group.notes);
			const at = order.findIndex((candidate) => candidate.id === note.id);
			const next = order[at + 1] ?? order[at - 1];
			const fallback = listRef.current
				?.closest("section")
				?.querySelector<HTMLButtonElement>("button");
			if (next) setFocusAfter(next.id);
			else fallback?.focus();
		}
		setNoteStatus(doc, note.id, status);
	}

	if (notes.length === 0) return null;
	return (
		<div
			ref={listRef}
			className="flex min-h-0 flex-col gap-4 overflow-y-auto px-4 pt-4 pb-3"
		>
			{groups.map((group) => (
				<div key={group.key} className="flex flex-col gap-2">
					<GroupHeading
						scene={group.scene}
						heading={group.heading}
						detached={group.detached}
					/>
					<ul className="flex flex-col gap-2">
						{group.notes.map((note) => (
							<li key={note.id}>
								<NoteCard
									note={note}
									selected={note.id === selected}
									canChange={canChange}
									onChoose={choose}
									onStatus={changeStatus}
								/>
							</li>
						))}
					</ul>
				</div>
			))}
			{closed.length > 0 ? (
				<div className="flex flex-col items-start gap-2">
					<Button
						variant="ghost"
						size="sm"
						className="-ml-2.5 text-ink-2"
						aria-expanded={showClosed}
						onClick={() => setShowClosed((shown) => !shown)}
					>
						{showClosed ? "Hide resolved" : "Show resolved"}
					</Button>
					{showClosed ? (
						<ul className="flex w-full flex-col gap-2">
							{closed.map((note) => (
								<li key={note.id}>
									<NoteCard
										note={note}
										selected={false}
										canChange={canChange}
										onChoose={choose}
										onStatus={changeStatus}
									/>
								</li>
							))}
						</ul>
					) : null}
				</div>
			) : null}
		</div>
	);
}

function Notes({ editor, doc }: { editor: Editor; doc: Y.Doc }) {
	const { project, canEdit } = useProject();
	const { state } = useProjectReader();
	const notes = useNotes(doc);
	const reading = useReading(project.id);
	const canUse = state?.canUse ?? false;
	if (!canUse && notes.length === 0) return null;
	return (
		<section
			aria-label="Notes"
			className="flex max-h-[40%] shrink-0 flex-col border-b border-rule"
		>
			{canUse ? (
				<ReadButtons
					projectId={project.id}
					editor={editor}
					doc={doc}
					reading={reading}
				/>
			) : null}
			{notes.length === 0 ? <div className="h-4" /> : null}
			<NoteList notes={notes} canChange={canEdit} editor={editor} doc={doc} />
		</section>
	);
}

// The top of the Reader tab on the Script: Read this scene and Read the script, then the notes,
// grouped by scene (DESIGN.md, The Reader, Notes). On the Desk there is no script open, and it
// takes no room.
export function NotesSlot() {
	const { editor, doc } = usePageState();
	if (!editor || !doc) return null;
	return <Notes editor={editor} doc={doc} />;
}

// On the Desk no script is open, so its notes are not listed; one quiet line says how many are
// open and leads to them on the Script, where they sit beside their lines.
export function DeskNotesLine() {
	const { project } = useProject();
	const { data } = useQuery({
		queryKey: readerKeys.notesCount(project.id),
		queryFn: () => api.reader.notesCount(project.id),
		retry: false,
	});
	const open = data?.open ?? 0;
	if (open === 0) return null;
	return (
		<p className="flex flex-wrap items-baseline gap-x-2 border-b border-rule px-4 py-3 text-small text-muted">
			<span>
				{open === 1 ? "1 open note" : `${open} open notes`} on the script.
			</span>
			<Link
				to={`/p/${project.id}/script`}
				onClick={() => {
					writeMarginOpen(project.id, true);
					writePanelTab(project.id, "reader");
				}}
				className="rounded-control text-ink underline decoration-rule-strong underline-offset-2 hover:decoration-ink"
			>
				Show notes
			</Link>
		</p>
	);
}
