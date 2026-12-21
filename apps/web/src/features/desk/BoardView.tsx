import { boardDocName } from "@scene/shared";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { Segmented } from "../../components/Segmented";
import { Busy } from "../../components/ui";
import type { Board } from "../../lib/api-types";
import { type SyncStatus, useCollabDoc } from "../../lib/collab";
import { useProject } from "../projects/ProjectContext";
import { usePresenceSource } from "../projects/presence-source";
import {
	DeskReaderButton,
	DeskReaderPanel,
	useDeskReader,
} from "../reader/desk";
import { BoardMenu, BoardReaderLine } from "../reader/desk/board";
import { BoardSurface } from "./BoardSurface";
import { DocumentView } from "./document-view";
import { type BoardViewMode, storedView, storeView } from "./last-board";
import { createBoardStore } from "./store";

const statusText: Record<SyncStatus, string> = {
	connecting: "Connecting…",
	saved: "Saved",
	saving: "Saving…",
	offline: "Offline. Changes stay on this device until you reconnect.",
	denied: "You can no longer edit this board.",
};

const views: { value: BoardViewMode; label: string }[] = [
	{ value: "free", label: "Free" },
	{ value: "document", label: "Document" },
];

export function BoardView({ board }: { board: Board }) {
	const { project, canEdit } = useProject();
	const collab = useCollabDoc(boardDocName(board.id));
	const store = useMemo(() => createBoardStore(collab.doc), [collab.doc]);
	usePresenceSource(collab.provider);
	const [params] = useSearchParams();
	// A link to an item on the board always opens the free view, where the item can be shown.
	const [view, setView] = useState(() =>
		params.has("focus") ? "free" : storedView(board.id),
	);
	const reader = useDeskReader();
	const denied = collab.status === "denied";
	const editable = canEdit && !denied;

	function choose(next: BoardViewMode) {
		setView(next);
		storeView(board.id, next);
	}

	return (
		<>
			<div className="flex h-11 shrink-0 items-center gap-4 border-b border-rule bg-surface pr-3 pl-4">
				<h2 className="min-w-0 truncate text-strong">{board.name}</h2>
				<p
					role="status"
					className={`min-w-0 truncate text-small ${denied ? "text-danger" : "text-muted"}`}
				>
					{(denied && collab.deniedReason) || statusText[collab.status]}
				</p>
				<BoardReaderLine boardId={board.id} />
				<div className="ml-auto flex shrink-0 items-center gap-2">
					<Segmented
						label="Board view"
						size="sm"
						value={view}
						onValueChange={choose}
						options={views}
					/>
					<BoardMenu store={store} boardId={board.id} canEdit={editable} />
					<DeskReaderButton reader={reader} />
				</div>
			</div>
			<div className="relative flex min-h-0 flex-1">
				<div className="relative min-w-0 flex-1">
					{!collab.ready ? (
						<Busy
							label="Opening board"
							className="absolute inset-0 bg-canvas"
						/>
					) : view === "free" ? (
						<BoardSurface
							store={store}
							canEdit={editable}
							projectId={project.id}
							boardId={board.id}
							loaded={collab.status !== "connecting"}
						/>
					) : (
						<DocumentView store={store} boardId={board.id} canEdit={editable} />
					)}
				</div>
				<DeskReaderPanel reader={reader} />
			</div>
		</>
	);
}
