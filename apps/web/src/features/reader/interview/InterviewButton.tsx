import { Glasses } from "lucide-react";
import { IconButton } from "../../../components/IconButton";
import { useProject } from "../../projects/ProjectContext";
import { useProjectReader } from "../state";
import { openInterview } from "./store";

// On a character frame's name tab and on the character's entry in the margin. Only for editors
// and owners, and only while the Reader is on for the project.
export function InterviewButton({
	characterId,
	name,
	className,
}: {
	characterId: string;
	name: string;
	className?: string;
}) {
	const { project } = useProject();
	const { state } = useProjectReader();
	if (!state?.canUse) return null;
	return (
		<IconButton
			label={`Interview ${name}`}
			size="sm"
			icon={<Glasses size={14} strokeWidth={1.5} />}
			className={className}
			onClick={() => openInterview(project.id, characterId)}
		/>
	);
}
