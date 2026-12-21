import type { ReaderAt } from "@scene/shared";
import type { Editor } from "@tiptap/core";
import { Pencil } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import * as Y from "yjs";
import { IconButton } from "../../components/IconButton";
import { Segmented } from "../../components/Segmented";
import { MarginBody, MarginPanel } from "../characters/margin";
import { usePageState } from "../page/context";
import { PENCIL_SHORTCUT } from "../page/shortcuts";
import { useProject } from "../projects/ProjectContext";
import { useCiteOnArrival } from "./ask/references";
import { useOpenForInterview } from "./interview/store";
import { healNotes, selectNote, useNotes } from "./notes/notes";
import { openPencil } from "./pencil/PencilLayer";
import { ReaderButton } from "./ReaderButton";
import { ReaderActions, ReaderBody } from "./ReaderTab";
import { requestAskFocus, takeAskFocus, useReaderShortcut } from "./shortcut";
import { useProjectReader } from "./state";

export type PanelTab = "scene" | "reader";

const tabKey = (projectId: string) => `scene:page:panel-tab:${projectId}`;

function readTab(projectId: string): PanelTab {
	try {
		return localStorage.getItem(tabKey(projectId)) === "reader"
			? "reader"
			: "scene";
	} catch {
		return "scene";
	}
}

export function writePanelTab(projectId: string, tab: PanelTab) {
	try {
		localStorage.setItem(tabKey(projectId), tab);
	} catch {
		// Not remembering is fine.
	}
}

// Which tab of the right-hand panel is showing, remembered per project in this browser.
function usePanelTab(projectId: string): [PanelTab, (tab: PanelTab) => void] {
	const [tab, setTab] = useState(() => readTab(projectId));
	const choose = useCallback(
		(next: PanelTab) => {
			writePanelTab(projectId, next);
			setTab(next);
		},
		[projectId],
	);
	return [tab, choose];
}

// The start of the element holding the cursor, so the server can keep what is near the writer
// if the script does not fit the model.
export function cursorAt(
	editor: Editor | null,
	doc: Y.Doc | null,
): ReaderAt | undefined {
	if (!editor || !doc || editor.isDestroyed) return undefined;
	const index = editor.state.selection.$from.index(0);
	const anchor = Y.relativePositionToJSON(
		Y.createRelativePositionFromTypeIndex(doc.getXmlFragment("content"), index),
	);
	return { anchor };
}

export interface ScriptReader {
	presence: ReturnType<typeof useProjectReader>["presence"];
	// The panel's tab: always Scene when there is no Reader tab.
	tab: PanelTab;
	showTab: (tab: PanelTab) => void;
	readerOpen: boolean;
	toggleReader: () => void;
	setupOpen: boolean;
	setSetupOpen: (open: boolean) => void;
	focusAskOpen: boolean;
	closeFocusAsk: () => void;
	// Opens the blue-pencil popover at the cursor or selection; false when it cannot be used.
	openBluePencil: () => boolean;
	// Chooses a note in the panel, opening the panel on the Reader tab if it is not showing.
	showNote: (id: string) => void;
}

// The Reader on the Script: the panel's tabs, the glasses button, Mod-J, the focus-mode field,
// and following a reference from the Desk once the script is open. `marginOpen` and
// `toggleMargin` are the right-hand panel's open state from useMarginOpen.
export function useScriptReader({
	marginOpen,
	toggleMargin,
	focus,
	synced,
}: {
	marginOpen: boolean;
	toggleMargin: () => void;
	focus: boolean;
	synced: boolean;
}): ScriptReader {
	const { project, canEdit } = useProject();
	const { presence, state } = useProjectReader();
	const { editor, doc } = usePageState();
	const [storedTab, setStoredTab] = usePanelTab(project.id);
	const tab = presence === "reader" ? storedTab : "scene";
	const [setupOpen, setSetupOpen] = useState(false);
	const [focusAskOpen, setFocusAskOpen] = useState(false);

	useCiteOnArrival(editor, doc, synced);
	// A note whose line changed element type is moved onto the line's new element by whoever may
	// change notes, so every client keeps finding it.
	useEffect(() => {
		if (!doc || !canEdit) return;
		const heal = () => {
			healNotes(doc);
		};
		heal();
		doc.on("update", heal);
		return () => doc.off("update", heal);
	}, [doc, canEdit]);
	useEffect(() => {
		if (!focus) setFocusAskOpen(false);
	}, [focus]);

	const showTab = useCallback(
		(next: PanelTab) => {
			setStoredTab(next);
			if (next === "reader") requestAskFocus();
		},
		[setStoredTab],
	);

	// The blue pencil, for whoever can ask the Reader to write; `selected` asks for a selection.
	const pencilFor = (selected: boolean): Editor | null => {
		if (!state?.enabled || !state.canUse || !editor || editor.isDestroyed)
			return null;
		if (!editor.isEditable) return null;
		if (selected && (editor.state.selection.empty || !editor.view.hasFocus()))
			return null;
		return editor;
	};
	const openBluePencil = (): boolean => {
		const target = pencilFor(false);
		if (target) openPencil(target);
		return target !== null;
	};
	useReaderShortcut(openBluePencil, PENCIL_SHORTCUT);

	const openReader = (): boolean => {
		// With text selected in the script, Mod-J is the blue pencil for that text
		// (DESIGN.md, The Reader, Suggestions); otherwise it asks.
		const selected = pencilFor(true);
		if (selected) {
			openPencil(selected);
			return true;
		}
		if (presence === "setup" && !focus) {
			setSetupOpen(true);
			return true;
		}
		if (presence !== "reader") return false;
		if (focus) {
			setFocusAskOpen(true);
			requestAskFocus();
			return true;
		}
		if (!marginOpen) toggleMargin();
		showTab("reader");
		return true;
	};
	useReaderShortcut(openReader);
	// An interview started from the margin shows in the Reader tab.
	useOpenForInterview(project.id, () => {
		if (!marginOpen) toggleMargin();
		setStoredTab("reader");
	});

	const readerOpen = marginOpen && tab === "reader";
	const showNote = (id: string) => {
		// The note's card takes focus, not the ask field, even if it was waiting for it.
		takeAskFocus(() => {})();
		selectNote(id, { focus: !focus });
		if (focus || presence !== "reader") return;
		if (!marginOpen) toggleMargin();
		setStoredTab("reader");
	};
	return {
		presence,
		tab,
		showTab,
		readerOpen,
		toggleReader: () => (readerOpen ? toggleMargin() : openReader()),
		setupOpen,
		setSetupOpen,
		focusAskOpen,
		closeFocusAsk: () => {
			setFocusAskOpen(false);
			editor?.commands.focus();
		},
		showNote,
		openBluePencil,
	};
}

// The glasses in the Script toolbar, with the number of open notes once the Reader is on.
export function ReaderToolbarButton({ reader }: { reader: ScriptReader }) {
	const { doc } = usePageState();
	const { state } = useProjectReader();
	const notes = useNotes(doc);
	const count = state?.connected
		? notes.filter((note) => note.status === "open").length
		: 0;
	return (
		<ReaderButton
			presence={reader.presence}
			pressed={reader.readerOpen}
			onToggle={reader.toggleReader}
			setupOpen={reader.setupOpen}
			onSetupOpenChange={reader.setSetupOpen}
			count={count}
		/>
	);
}

// The blue pencil in the Script toolbar, for editors and owners once the Reader is on. It is
// an ordinary tool, in ink like the others; pencil blue is only for what the Reader wrote.
export function PencilToolbarButton({ reader }: { reader: ScriptReader }) {
	const { state } = useProjectReader();
	const { canEdit } = useProject();
	if (!state?.enabled || !state.canUse || !canEdit) return null;
	return (
		<IconButton
			label="Blue pencil"
			shortcut={PENCIL_SHORTCUT}
			size="sm"
			icon={<Pencil size={16} strokeWidth={1.5} />}
			onMouseDown={(event) => event.preventDefault()}
			onClick={reader.openBluePencil}
		/>
	);
}

const TABS = [
	{ value: "scene" as const, label: "Scene" },
	{ value: "reader" as const, label: "Reader" },
];

// The right-hand panel on the Script. With a model connected its header is a choice of Scene
// (the character margin) and Reader; with none it is the margin exactly as it was.
export function SidePanel({
	reader,
	drawer,
	onClose,
}: {
	reader: ScriptReader;
	drawer: boolean;
	onClose: () => void;
}) {
	const { editor, doc } = usePageState();
	if (reader.presence !== "reader") {
		return (
			<MarginPanel drawer={drawer} onClose={onClose}>
				<MarginBody />
			</MarginPanel>
		);
	}
	return (
		<MarginPanel
			drawer={drawer}
			onClose={onClose}
			header={
				<div className="flex min-w-0 flex-1 items-center gap-2">
					<Segmented
						label="Panel"
						size="sm"
						value={reader.tab}
						onValueChange={reader.showTab}
						options={TABS}
					/>
					{reader.tab === "reader" ? (
						<div className="ml-auto">
							<ReaderActions />
						</div>
					) : null}
				</div>
			}
		>
			{reader.tab === "scene" ? (
				<MarginBody />
			) : (
				<ReaderBody
					at={() => cursorAt(editor, doc)}
					onEscape={() => editor?.commands.focus()}
				/>
			)}
		</MarginPanel>
	);
}

// Focus mode hides the panel; Mod-J there opens one field at the bottom of the window with the
// answer above it. Escape dismisses it and gives the keyboard back to the script.
export function FocusAsk({ onClose }: { onClose: () => void }) {
	const { editor, doc } = usePageState();
	return (
		<div
			role="dialog"
			aria-label="Ask the Reader"
			onKeyDown={(event) => {
				if (event.key !== "Escape") return;
				event.preventDefault();
				onClose();
			}}
			className="layer-raised fixed bottom-6 left-1/2 z-floating flex w-[min(40rem,calc(100%-3rem))] -translate-x-1/2 animate-enter flex-col"
		>
			<ReaderBody at={() => cursorAt(editor, doc)} latestOnly />
		</div>
	);
}
