import { NodeToolbar, Position } from "@xyflow/react";
import { Glasses } from "lucide-react";
import { useState } from "react";
import { Button } from "../../../components/Button";
import { Dialog } from "../../../components/Dialog";
import { useDesk } from "../../desk/context";
import type { DeskItem } from "../../desk/store";
import { useProject } from "../../projects/ProjectContext";
import { useProjectReader } from "../state";
import { useDeskJobs } from "./jobs";

const icon = { size: 16, strokeWidth: 1.5 } as const;

// What the Reader can do with this item for this person: describe an image where the model reads
// images, or transcribe audio where a transcription model is connected. Nothing for viewers, or
// when the Reader is off.
function useItemActions(item: DeskItem) {
	const { canEdit } = useDesk();
	const { state } = useProjectReader();
	if (!canEdit || !state?.canUse) return null;
	if (item.type === "image" && state.images) return "describe" as const;
	if (item.type === "audio" && state.transcription)
		return "transcribe" as const;
	return null;
}

export function ItemReaderActions({ item }: { item: DeskItem }) {
	const { boardId } = useDesk();
	const { project } = useProject();
	const action = useItemActions(item);
	const { jobs, working, all } = useDeskJobs(project.id, boardId);
	const [confirming, setConfirming] = useState(false);
	if (!action) return null;
	const busy = working.has(item.id) || (action === "describe" && all !== null);

	if (action === "transcribe") {
		return (
			<Button
				variant="ghost"
				size="sm"
				icon={<Glasses {...icon} />}
				disabled={busy}
				onClick={() => void jobs.transcribe(item.id)}
			>
				{working.has(item.id) ? "Transcribing" : "Transcribe"}
			</Button>
		);
	}

	const described =
		item.type === "image" && (item.description ?? "").trim() !== "";
	const writers = item.type === "image" && item.describedBy === "writer";
	return (
		<>
			<Button
				variant="ghost"
				size="sm"
				icon={<Glasses {...icon} />}
				disabled={busy}
				onClick={() => {
					if (writers) setConfirming(true);
					else void jobs.describe(item.id);
				}}
			>
				{working.has(item.id)
					? "Describing"
					: described
						? "Describe again"
						: "Describe"}
			</Button>
			<Dialog
				open={confirming}
				onOpenChange={setConfirming}
				title="Replace your description?"
				description="The Reader will write a new description of this image in place of the one you wrote."
			>
				<div className="flex justify-end gap-2">
					<Button onClick={() => setConfirming(false)}>Cancel</Button>
					<Button
						variant="primary"
						onClick={() => {
							setConfirming(false);
							void jobs.describe(item.id);
						}}
					>
						Replace
					</Button>
				</div>
			</Dialog>
		</>
	);
}

// Floats over the selected item on the board, as its selection actions.
export function ReaderItemToolbar({ item }: { item: DeskItem }) {
	const action = useItemActions(item);
	if (!action) return null;
	return (
		<NodeToolbar position={Position.Top} offset={8}>
			<div className="layer-raised nodrag nopan flex animate-enter items-center p-1">
				<ItemReaderActions item={item} />
			</div>
		</NodeToolbar>
	);
}
