import type { ProjectFormat } from "../../lib/api-types";

export const formats: {
	value: ProjectFormat;
	label: string;
	description: string;
}[] = [
	{ value: "film", label: "Film", description: "Screenplay" },
	{ value: "tv", label: "Television", description: "Teleplay for an episode" },
	{
		value: "stage",
		label: "Stage play",
		description: "Play script for the theatre",
	},
	{
		value: "audio",
		label: "Audio drama",
		description: "Radio and podcast drama",
	},
];

export function formatLabel(format: ProjectFormat) {
	return formats.find((f) => f.value === format)?.label ?? format;
}
