import type { Editor } from "@tiptap/core";
import { useEffect, useId, useReducer, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "../../../components/Button";
import { usePageState } from "../../page/context";
import { useProject } from "../../projects/ProjectContext";
import { useProjectReader } from "../state";
import { showNoteMarks } from "./marks";
import { KIND_LABELS, type NoteView, setNoteStatus, useNotes } from "./notes";

const WIDTH = 288;
const GAP = 8;

function markOf(target: EventTarget | null): HTMLElement | null {
	return target instanceof Element
		? target.closest<HTMLElement>(".reader-note-mark")
		: null;
}

function place(target: HTMLElement) {
	const box = target.getBoundingClientRect();
	const roomRight = window.innerWidth - box.right - GAP >= WIDTH + GAP;
	const left = roomRight ? box.right + GAP : box.left - GAP - WIDTH;
	return { left: Math.max(GAP, left), top: box.top - 10, width: WIDTH };
}

function NoteText({ note }: { note: NoteView }) {
	return (
		<>
			<span className="text-small text-muted">{KIND_LABELS[note.kind]}</span>
			<span className="text-body break-words text-ink">{note.text}</span>
		</>
	);
}

// What the marks in the margin do: show their notes in a popover on hover or keyboard focus,
// and choose the note in the panel when activated. In focus mode (`inPlace`) the panel is
// hidden, so activating a mark opens its notes beside it instead, with Resolve and Dismiss. The
// marks themselves are drawn by ReaderNoteMarks, which this turns on once the Reader is on.
export function NoteMarks({
	editor,
	onSelect,
	inPlace = false,
}: {
	editor: Editor;
	onSelect: (id: string) => void;
	inPlace?: boolean;
}) {
	const { state } = useProjectReader();
	const { canEdit } = useProject();
	const { doc } = usePageState();
	const notes = useNotes(doc);
	// Notes already made stay readable when the owner turns the Reader off.
	const enabled = Boolean(state?.connected);
	const [hovered, setHovered] = useState<HTMLElement | null>(null);
	const [focused, setFocused] = useState<HTMLElement | null>(null);
	const [pinned, setPinned] = useState<HTMLElement | null>(null);
	const pinnedRef = useRef<HTMLDivElement>(null);
	const place_ = useRef(inPlace);
	place_.current = inPlace;
	const [, redraw] = useReducer((n: number) => n + 1, 0);
	const tipId = useId();
	const select = useRef(onSelect);
	select.current = onSelect;

	useEffect(() => {
		showNoteMarks(editor, enabled);
	}, [editor, enabled]);

	useEffect(() => {
		const dom = editor.view.dom;
		const over = (event: Event) => {
			const mark = markOf(event.target);
			if (mark) setHovered(mark);
		};
		const out = (event: Event) => {
			const mark = markOf(event.target);
			const into = markOf((event as PointerEvent).relatedTarget);
			if (mark && into !== mark) setHovered(null);
		};
		const focusIn = (event: Event) => setFocused(markOf(event.target));
		const focusOut = () => setFocused(null);
		const click = (event: Event) => {
			const mark = markOf(event.target);
			const id = mark?.dataset.readerNote?.split(" ")[0];
			if (!id) return;
			event.preventDefault();
			if (place_.current && mark) setPinned(mark);
			else select.current(id);
		};
		dom.addEventListener("pointerover", over);
		dom.addEventListener("pointerout", out);
		dom.addEventListener("focusin", focusIn);
		dom.addEventListener("focusout", focusOut);
		dom.addEventListener("click", click);
		// The page scrolls under a popover that is showing; it follows its mark.
		window.addEventListener("scroll", redraw, true);
		return () => {
			dom.removeEventListener("pointerover", over);
			dom.removeEventListener("pointerout", out);
			dom.removeEventListener("focusin", focusIn);
			dom.removeEventListener("focusout", focusOut);
			dom.removeEventListener("click", click);
			window.removeEventListener("scroll", redraw, true);
		};
	}, [editor]);

	const notesOf = (mark: HTMLElement | null) => {
		const ids = mark?.isConnected
			? (mark.dataset.readerNote?.split(" ") ?? [])
			: [];
		return notes.filter(
			(note) => ids.includes(note.id) && note.status === "open",
		);
	};
	const open = notesOf(pinned);
	const target = pinned ? null : (focused ?? hovered);
	const shown = notesOf(target);

	useEffect(() => {
		if (!inPlace) setPinned(null);
	}, [inPlace]);

	// The pinned notes take the keyboard as they open.
	useEffect(() => {
		if (!pinned) return;
		const box = pinnedRef.current;
		(box?.querySelector<HTMLElement>("button") ?? box)?.focus();
	}, [pinned]);

	// Once every note at a pinned mark is resolved or dismissed, the mark is gone and the
	// writer goes back to the script.
	useEffect(() => {
		if (pinned && open.length === 0) {
			setPinned(null);
			editor.commands.focus(undefined, { scrollIntoView: false });
		}
	}, [pinned, open.length, editor]);

	useEffect(() => {
		if (!target || shown.length === 0) return;
		target.setAttribute("aria-describedby", tipId);
		return () => target.removeAttribute("aria-describedby");
	}, [target, shown.length, tipId]);

	if (pinned && open.length > 0) {
		const close = (back: boolean) => {
			setPinned(null);
			if (back) pinned.focus();
		};
		return createPortal(
			<div
				ref={pinnedRef}
				role="dialog"
				aria-label="Reader note"
				tabIndex={-1}
				onKeyDown={(event) => {
					if (event.key !== "Escape") return;
					event.preventDefault();
					close(true);
				}}
				onBlur={(event) => {
					if (!event.currentTarget.contains(event.relatedTarget as Node | null))
						close(false);
				}}
				className="layer-raised fixed z-menu flex animate-enter flex-col gap-3 p-3"
				style={place(pinned)}
			>
				{open.map((note) => (
					<div key={note.id} className="flex flex-col gap-0.5">
						<NoteText note={note} />
						{canEdit && doc ? (
							<div className="-ml-2.5 flex gap-1 pt-1">
								<Button
									variant="ghost"
									size="sm"
									onClick={() => setNoteStatus(doc, note.id, "resolved")}
								>
									Resolve
								</Button>
								<Button
									variant="ghost"
									size="sm"
									onClick={() => setNoteStatus(doc, note.id, "dismissed")}
								>
									Dismiss
								</Button>
							</div>
						) : null}
					</div>
				))}
			</div>,
			document.body,
		);
	}

	if (!target || shown.length === 0) return null;
	return createPortal(
		<div
			id={tipId}
			role="tooltip"
			className="layer-raised pointer-events-none fixed z-menu flex animate-enter flex-col gap-3 p-3"
			style={place(target)}
		>
			{shown.map((note) => (
				<div key={note.id} className="flex flex-col gap-0.5">
					<NoteText note={note} />
				</div>
			))}
		</div>,
		document.body,
	);
}
