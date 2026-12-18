import type {
	ElementLayout,
	ElementType,
	FormatId,
	FormatProfile,
} from "./types";
import { ELEMENT_TYPES } from "./types";

// All measurements are in Courier 12 pt columns (10 per inch) from a left margin of 1.5 inches,
// with a 1 inch right margin, so a full line is 60 columns.
function element(
	indent: number,
	width: number,
	uppercase: boolean,
	blankLinesBefore: number,
	align: ElementLayout["align"] = "left",
): ElementLayout {
	return { indent, width, uppercase, blankLinesBefore, align };
}

const screenplay: Record<ElementType, ElementLayout> = {
	scene_heading: element(0, 60, true, 1),
	action: element(0, 60, false, 1),
	character: element(22, 38, true, 1),
	dialogue: element(10, 35, false, 0),
	parenthetical: element(16, 25, false, 0),
	transition: element(40, 20, true, 1, "right"),
	shot: element(0, 60, true, 1),
};

const withoutShot = ELEMENT_TYPES.filter((type) => type !== "shot");

export const FORMATS: Record<FormatId, FormatProfile> = {
	film: {
		id: "film",
		label: "Film",
		linesPerPage: 55,
		elements: screenplay,
		available: [...ELEMENT_TYPES],
	},
	tv: {
		id: "tv",
		label: "Television",
		linesPerPage: 55,
		elements: screenplay,
		available: [...ELEMENT_TYPES],
	},
	stage: {
		id: "stage",
		label: "Stage play",
		linesPerPage: 55,
		elements: {
			scene_heading: element(0, 60, true, 1, "center"),
			action: element(20, 40, false, 1),
			character: element(0, 60, true, 1, "center"),
			dialogue: element(0, 60, false, 0),
			parenthetical: element(10, 40, false, 0),
			transition: element(40, 20, true, 1, "right"),
			shot: element(0, 60, true, 1),
		},
		available: withoutShot,
	},
	audio: {
		id: "audio",
		label: "Audio drama",
		linesPerPage: 55,
		elements: {
			scene_heading: element(0, 60, true, 1),
			action: element(0, 60, true, 1),
			character: element(0, 20, true, 1),
			dialogue: element(20, 40, false, 0),
			parenthetical: element(20, 40, false, 0),
			transition: element(40, 20, true, 1, "right"),
			shot: element(0, 60, true, 1),
		},
		available: withoutShot,
	},
};
