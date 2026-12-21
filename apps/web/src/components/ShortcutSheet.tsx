import { useQuery } from "@tanstack/react-query";
import {
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useId,
	useState,
} from "react";
import { DESK_KEYS, TOOLS } from "../features/desk/tools";
import { ELEMENT_SHORTCUTS } from "../features/page/keymap";
import { ELEMENT_LABELS } from "../features/page/schema";
import {
	FOCUS_SHORTCUT,
	MARGIN_SHORTCUT,
	PENCIL_SHORTCUT,
	READER_SHORTCUT,
	TITLE_PAGE_SHORTCUT,
} from "../features/page/shortcuts";
import { readerKeys } from "../features/reader/state";
import { api } from "../lib/api";
import { Dialog } from "./Dialog";
import { Shortcut } from "./KeyCap";

type Entry = { label: string; keys: string[] };

const READER_ENTRY = "Ask the Reader";
const PENCIL_ENTRY = "Blue pencil";

// Keys are in the keymap form KeyCap reads ("Mod-Shift-z"); a second entry is an alternative.
// Each value comes from the code that handles it, so the sheet cannot drift from it.
export const SHORTCUT_GROUPS: { name: string; entries: Entry[] }[] = [
	{
		name: "Script",
		entries: [
			...ELEMENT_SHORTCUTS.map(({ type, key }) => ({
				label: ELEMENT_LABELS[type],
				keys: [key],
			})),
			{ label: "Next element", keys: ["Tab"] },
			{ label: "Previous element", keys: ["Shift-Tab"] },
			{ label: "Bold", keys: ["Mod-b"] },
			{ label: "Italic", keys: ["Mod-i"] },
			{ label: "Underline", keys: ["Mod-u"] },
			{ label: "Title page", keys: [TITLE_PAGE_SHORTCUT] },
			{ label: "Margin", keys: [MARGIN_SHORTCUT] },
			{ label: READER_ENTRY, keys: [READER_SHORTCUT] },
			{ label: PENCIL_ENTRY, keys: [PENCIL_SHORTCUT] },
			{ label: "Focus mode", keys: [FOCUS_SHORTCUT] },
			{ label: "Leave focus mode", keys: ["Escape"] },
			{ label: "Open a character cue on the Desk", keys: ["Mod-Enter"] },
		],
	},
	{
		name: "Desk",
		entries: [
			...TOOLS.map((tool) => ({ label: tool.label, keys: [tool.key] })),
			{ label: "Back to Select", keys: [DESK_KEYS.select] },
			{ label: "Move the selected item", keys: [DESK_KEYS.move] },
			{ label: "Resize the selected item", keys: [DESK_KEYS.resize] },
			{ label: "Duplicate", keys: [DESK_KEYS.duplicate] },
			{ label: "Delete", keys: DESK_KEYS.delete },
			{ label: "Undo", keys: [DESK_KEYS.undo] },
			{ label: "Redo", keys: DESK_KEYS.redo },
			{ label: READER_ENTRY, keys: [READER_SHORTCUT] },
		],
	},
	{
		name: "General",
		entries: [
			{ label: "Keyboard shortcuts", keys: ["?"] },
			{ label: "Close a dialog, menu, or notice", keys: ["Escape"] },
		],
	},
];

const OpenContext = createContext<() => void>(() => {});

export function useShortcutSheet() {
	return useContext(OpenContext);
}

// Typing a question mark into a field, the script, or a note must type it.
function isTyping(target: EventTarget | null) {
	if (!(target instanceof Element)) return false;
	return (
		target.closest(
			'input, textarea, select, [contenteditable]:not([contenteditable="false"])',
		) !== null
	);
}

export function ShortcutSheetProvider({ children }: { children: ReactNode }) {
	const [open, setOpen] = useState(false);
	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			if (event.key !== "?" || event.metaKey || event.ctrlKey || event.altKey)
				return;
			if (event.defaultPrevented || isTyping(event.target)) return;
			// Another dialog keeps the keyboard until it closes.
			if (document.querySelector('[role="dialog"], [role="alertdialog"]'))
				return;
			event.preventDefault();
			setOpen(true);
		}
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, []);
	return (
		<OpenContext.Provider value={() => setOpen(true)}>
			{children}
			<Dialog
				open={open}
				onOpenChange={setOpen}
				title="Keyboard shortcuts"
				size="lg"
			>
				<ShortcutGroups />
			</Dialog>
		</OpenContext.Provider>
	);
}

// The Reader's keys are listed only where there is a Reader: with no model connected, nothing
// on any screen mentions it.
function ShortcutGroups() {
	const reader = useQuery({
		queryKey: readerKeys.instance,
		queryFn: api.reader.instance,
		retry: false,
	});
	const hasReader = reader.data?.connected === true;
	return (
		<div className="grid gap-x-10 gap-y-6 sm:grid-cols-2">
			{SHORTCUT_GROUPS.map((group, index) => (
				<Group
					key={group.name}
					name={group.name}
					entries={group.entries.filter(
						(entry) =>
							hasReader ||
							(entry.label !== READER_ENTRY && entry.label !== PENCIL_ENTRY),
					)}
					className={index === 0 ? "sm:row-span-2" : ""}
				/>
			))}
		</div>
	);
}

function Group({
	name,
	entries,
	className,
}: {
	name: string;
	entries: Entry[];
	className: string;
}) {
	const headingId = useId();
	return (
		<section aria-labelledby={headingId} className={className}>
			<h3 id={headingId} className="mb-2 text-label text-muted">
				{name}
			</h3>
			<dl className="flex flex-col">
				{entries.map((entry) => (
					<div
						key={entry.label}
						className="flex min-h-8 items-center justify-between gap-4 border-b border-rule last:border-b-0"
					>
						<dt className="text-body text-ink">{entry.label}</dt>
						<dd className="flex items-center gap-1.5 text-small text-muted">
							{entry.keys.map((keys, index) => (
								<span key={keys} className="flex items-center gap-1.5">
									{index > 0 ? "or" : null}
									<Shortcut keys={keys} />
								</span>
							))}
						</dd>
					</div>
				))}
			</dl>
		</section>
	);
}
