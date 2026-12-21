import * as RadixPopover from "@radix-ui/react-popover";
import type { SuggestMode } from "@scene/shared";
import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import {
	type FormEvent,
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { Button } from "../../../components/Button";
import { shortcutKeys } from "../../../components/KeyCap";
import { Popover, PopoverContent } from "../../../components/Popover";
import { usePageState } from "../../page/context";
import { useProject } from "../../projects/ProjectContext";
import { askForSuggestion } from "./run";
import { ACCEPT_SHORTCUT, pendingSuggestion } from "./suggestion";
import { continueTarget, type PencilTarget, pencilTarget } from "./target";

// The editor whose blue-pencil popover is open, if any. Mod-J opens it (see script.tsx).
let openFor: Editor | null = null;
const listeners = new Set<() => void>();

function setOpenFor(editor: Editor | null) {
	openFor = editor;
	for (const listener of listeners) listener();
}

export function openPencil(editor: Editor) {
	setOpenFor(editor);
}

function useOpenFor(): Editor | null {
	return useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		() => openFor,
	);
}

// The line the popover hangs from: the last line the selection touches.
function lineBox(editor: Editor, target: PencilTarget): DOMRect {
	const $to = editor.state.doc.resolve(
		target.kind === "words" ? target.to : target.to - 1,
	);
	const dom = editor.view.nodeDOM($to.before(1));
	return dom instanceof HTMLElement
		? dom.getBoundingClientRect()
		: editor.view.dom.getBoundingClientRect();
}

const ACTIONS: { label: string; mode: SuggestMode; instruction?: string }[] = [
	{ label: "Other ways to say this", mode: "alternatives" },
	{ label: "Tighten", mode: "rewrite", instruction: "Tighten" },
	{ label: "Continue from here", mode: "continue" },
];

function BluePencil({ editor, close }: { editor: Editor; close: () => void }) {
	const { project } = useProject();
	const { doc } = usePageState();
	const [instruction, setInstruction] = useState("");
	const fieldRef = useRef<HTMLInputElement>(null);
	// Where the popover was opened; the target is read again when the writer chooses, since
	// other people's edits may have moved it meanwhile.
	const anchor = useMemo(() => {
		const target = pencilTarget(editor.state) ?? continueTarget(editor.state);
		return {
			current: { getBoundingClientRect: () => lineBox(editor, target) },
		};
	}, [editor]);
	// In an empty line there is nothing to rewrite: the Reader can only carry on from here, and
	// the field says how.
	const [hasText] = useState(() => pencilTarget(editor.state) !== null);

	function ask(mode: SuggestMode, text?: string) {
		const target =
			mode === "continue"
				? continueTarget(editor.state)
				: pencilTarget(editor.state);
		close();
		// The keyboard goes back to the script at once, not when the popover has faded, so
		// Up, Down, Escape, and Mod-Enter reach the suggestion as soon as it is there.
		editor.view.focus();
		if (!target || !doc) return;
		askForSuggestion(editor, doc, project.id, {
			mode,
			instruction: text,
			target,
		});
	}

	function submit(event: FormEvent) {
		event.preventDefault();
		const text = instruction.trim();
		if (text) ask(hasText ? "rewrite" : "continue", text);
	}

	return (
		<Popover open onOpenChange={(open) => (open ? null : close())}>
			<RadixPopover.Anchor virtualRef={anchor} />
			<PopoverContent
				side="bottom"
				align="start"
				aria-label="Blue pencil"
				className="flex w-80 flex-col gap-1 p-1"
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					fieldRef.current?.focus();
				}}
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					if (!editor.isDestroyed) editor.commands.focus();
				}}
			>
				<div className="flex flex-col">
					{ACTIONS.map((action) => (
						<Button
							key={action.label}
							variant="ghost"
							size="sm"
							className="justify-start"
							disabled={!hasText && action.mode !== "continue"}
							onClick={() => ask(action.mode, action.instruction)}
						>
							{action.label}
						</Button>
					))}
				</div>
				<form onSubmit={submit} className="p-1">
					<input
						ref={fieldRef}
						aria-label="Tell the Reader what to do"
						placeholder="Tell the Reader what to do"
						value={instruction}
						maxLength={1000}
						onChange={(event) => setInstruction(event.target.value)}
						className="field-control"
					/>
				</form>
			</PopoverContent>
		</Popover>
	);
}

function announcement(editor: Editor): string {
	const pending = pendingSuggestion(editor.state);
	if (!pending) return "";
	if (pending.failure) return pending.failure.sentence;
	if (pending.status === "reading" && pending.alternatives.length === 0)
		return "The Reader is reading.";
	if (pending.status !== "ready") return "";
	const keys = `Accept is ${shortcutKeys(ACCEPT_SHORTCUT).join(" ")}, Discard is Escape.`;
	const count = pending.alternatives.length;
	return count > 1
		? `${count} alternatives from the Reader beneath the line. Up and Down choose, ${keys}`
		: `A suggestion from the Reader beneath the line. ${keys}`;
}

// The blue pencil on the Script: the popover Mod-J opens over a line, and a spoken line for
// what the Reader suggests. The suggestion itself is drawn on the sheet by ReaderPencil.
export function PencilLayer({ editor }: { editor: Editor }) {
	const open = useOpenFor() === editor;
	// The popover belongs to this editor; it goes when the script does.
	useEffect(
		() => () => {
			if (openFor === editor) setOpenFor(null);
		},
		[editor],
	);
	const status = useEditorState({
		editor,
		selector: ({ editor }) => announcement(editor),
	});
	return (
		<>
			<p role="status" data-testid="pencil-status" className="sr-only">
				{status}
			</p>
			{open ? (
				<BluePencil editor={editor} close={() => setOpenFor(null)} />
			) : null}
		</>
	);
}
