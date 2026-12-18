import { boardDocName } from "@scene/shared";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router";
import { Loading } from "../../components/ui";
import type { Board } from "../../lib/api-types";
import { type SyncStatus, useCollabDoc } from "../../lib/collab";
import { useProject } from "../projects/ProjectContext";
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

const views: { id: BoardViewMode; label: string }[] = [
	{ id: "free", label: "Free" },
	{ id: "document", label: "Document" },
];

export function BoardView({ board }: { board: Board }) {
	const { project, canEdit } = useProject();
	const collab = useCollabDoc(boardDocName(board.id));
	const store = useMemo(() => createBoardStore(collab.doc), [collab.doc]);
	const [params] = useSearchParams();
	// A link to an item on the board always opens the free view, where the item can be shown.
	const [view, setView] = useState(() =>
		params.has("focus") ? "free" : storedView(board.id),
	);
	const denied = collab.status === "denied";
	const editable = canEdit && !denied;

	function choose(next: BoardViewMode) {
		setView(next);
		storeView(board.id, next);
	}

	return (
		<>
			<div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule px-4 py-2">
				<h2 className="truncate text-lg">{board.name}</h2>
				<p
					role="status"
					className={`text-xs ${denied ? "text-danger" : "text-muted"}`}
				>
					{(denied && collab.deniedReason) || statusText[collab.status]}
				</p>
				<fieldset className="ml-auto flex rounded-md border border-rule p-0.5">
					<legend className="sr-only">Board view</legend>
					{views.map((v) => (
						<button
							key={v.id}
							type="button"
							aria-pressed={view === v.id}
							onClick={() => choose(v.id)}
							className={`rounded px-3 py-1 text-sm ${view === v.id ? "bg-accent text-on-accent" : "text-ink-soft hover:text-ink"}`}
						>
							{v.label}
						</button>
					))}
				</fieldset>
			</div>
			<div className="relative flex-1">
				{!collab.ready ? (
					<Loading label="Opening board" />
				) : view === "free" ? (
					<BoardSurface
						store={store}
						canEdit={editable}
						projectId={project.id}
						boardId={board.id}
					/>
				) : (
					<DocumentView store={store} canEdit={editable} />
				)}
			</div>
		</>
	);
}
