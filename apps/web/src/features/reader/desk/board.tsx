import { Ellipsis, Glasses, X } from "lucide-react";
import { Button } from "../../../components/Button";
import { IconButton } from "../../../components/IconButton";
import {
	Menu,
	MenuContent,
	MenuItem,
	MenuTrigger,
} from "../../../components/Menu";
import { type BoardStore, useBoardItems } from "../../desk/store";
import { useProject } from "../../projects/ProjectContext";
import { useProjectReader } from "../state";
import { useDeskJobs } from "./jobs";

const icon = { size: 16, strokeWidth: 1.5 } as const;

// Images with no description yet, in the board's reading order.
function undescribed(store: BoardStore): string[] {
	return store
		.getItems()
		.filter((item) => item.type === "image" && !(item.description ?? "").trim())
		.map((item) => item.id);
}

// The board's menu in the board bar. Its one item is the Reader's, so it is there only for
// editors and owners while the Reader is on, with a model that reads images.
export function BoardMenu({
	store,
	boardId,
	canEdit,
}: {
	store: BoardStore;
	boardId: string;
	canEdit: boolean;
}) {
	const { project } = useProject();
	const { state } = useProjectReader();
	const items = useBoardItems(store);
	const { jobs, all } = useDeskJobs(project.id, boardId);
	if (!canEdit || !state?.canUse || !state.images) return null;
	const waiting = items.some(
		(item) => item.type === "image" && !(item.description ?? "").trim(),
	);
	return (
		<Menu>
			<MenuTrigger asChild>
				<IconButton
					label="Board options"
					size="sm"
					icon={<Ellipsis {...icon} />}
				/>
			</MenuTrigger>
			<MenuContent align="end" className="min-w-56">
				<MenuItem
					icon={<Glasses {...icon} />}
					disabled={!waiting || all !== null}
					onSelect={() => void jobs.describeAll(undescribed(store))}
				>
					Describe all images
				</MenuItem>
			</MenuContent>
		</Menu>
	);
}

// One line in the board bar while the Reader describes a whole board, and afterwards what came
// of it, or of describing or transcribing a single item.
export function BoardReaderLine({ boardId }: { boardId: string }) {
	const { project } = useProject();
	const { jobs, all, stopping, message } = useDeskJobs(project.id, boardId);
	if (all) {
		return (
			<div className="flex min-w-0 items-center gap-2">
				<p
					role="status"
					className="flex min-w-0 items-center gap-1.5 text-small text-ink-2 tabular-nums"
				>
					<Glasses aria-hidden size={14} strokeWidth={1.5} />
					<span className="truncate">
						Describing {Math.min(all.done + 1, all.total)} of {all.total}
					</span>
				</p>
				<Button
					variant="ghost"
					size="sm"
					aria-label="Stop describing"
					disabled={stopping}
					onClick={() => jobs.stop()}
				>
					{stopping ? "Stopping" : "Stop"}
				</Button>
			</div>
		);
	}
	if (!message) return null;
	return (
		<div className="flex min-w-0 items-center gap-1">
			<p role="status" className="min-w-0 truncate text-small text-ink">
				{message}
			</p>
			<IconButton
				label="Dismiss"
				size="sm"
				icon={<X {...icon} />}
				onClick={() => jobs.dismiss()}
			/>
		</div>
	);
}
