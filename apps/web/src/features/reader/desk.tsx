import { useCallback, useState, useSyncExternalStore } from "react";
import { MarginPanel } from "../characters/margin";
import { useProject } from "../projects/ProjectContext";
import { useOpenForInterview } from "./interview/store";
import { ReaderButton } from "./ReaderButton";
import { ReaderActions, ReaderBody } from "./ReaderTab";
import { requestAskFocus, useReaderShortcut } from "./shortcut";
import { useProjectReader } from "./state";

const openKey = (projectId: string) => `scene:desk:reader:${projectId}`;

function readOpen(projectId: string): boolean {
	try {
		return localStorage.getItem(openKey(projectId)) === "open";
	} catch {
		return false;
	}
}

// Below this the panel lies over the board as a drawer instead of narrowing it.
const DOCKED = "(min-width: 1024px)";

function subscribeDocked(listener: () => void) {
	const query = window.matchMedia(DOCKED);
	query.addEventListener("change", listener);
	return () => query.removeEventListener("change", listener);
}

// The Reader on the Desk: the same panel, docked on the right, with the Reader tab only. Its
// open state is remembered per project in this browser.
export function useDeskReader() {
	const { project } = useProject();
	const { presence } = useProjectReader();
	const [stored, setStored] = useState(() => readOpen(project.id));
	const [setupOpen, setSetupOpen] = useState(false);
	const docked = useSyncExternalStore(
		subscribeDocked,
		() => window.matchMedia(DOCKED).matches,
	);
	const setOpen = useCallback(
		(open: boolean) => {
			try {
				localStorage.setItem(openKey(project.id), open ? "open" : "closed");
			} catch {
				// Not remembering is fine.
			}
			setStored(open);
		},
		[project.id],
	);
	const open = presence === "reader" && stored;

	const openReader = (): boolean => {
		if (presence === "setup") {
			setSetupOpen(true);
			return true;
		}
		if (presence !== "reader") return false;
		setOpen(true);
		requestAskFocus();
		return true;
	};
	useReaderShortcut(openReader);
	useOpenForInterview(project.id, () => setOpen(true));

	return {
		presence,
		open,
		drawer: !docked,
		close: () => setOpen(false),
		toggle: () => (open ? setOpen(false) : openReader()),
		setupOpen,
		setSetupOpen,
	};
}

export type DeskReader = ReturnType<typeof useDeskReader>;

export function DeskReaderButton({ reader }: { reader: DeskReader }) {
	return (
		<ReaderButton
			presence={reader.presence}
			pressed={reader.open}
			onToggle={reader.toggle}
			setupOpen={reader.setupOpen}
			onSetupOpenChange={reader.setSetupOpen}
		/>
	);
}

export function DeskReaderPanel({ reader }: { reader: DeskReader }) {
	if (!reader.open) return null;
	const panel = (
		<MarginPanel
			drawer={reader.drawer}
			onClose={reader.close}
			label="Reader"
			header={
				<div className="flex min-w-0 flex-1 items-center gap-2">
					<h2 className="text-label text-ink">Reader</h2>
					<div className="ml-auto">
						<ReaderActions />
					</div>
				</div>
			}
		>
			<ReaderBody desk />
		</MarginPanel>
	);
	if (reader.drawer) return panel;
	// The Desk's height comes from the window, not from what is in it: docked, the panel takes
	// its width beside the board and scrolls inside the board's height.
	return (
		<div className="relative w-72 shrink-0">
			<div className="absolute inset-0 flex">{panel}</div>
		</div>
	);
}
