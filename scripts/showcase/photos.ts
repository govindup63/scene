// The photographs on the "Low Tide" boards: the places, and the archival portraits pinned as
// reference for the three characters. Each is public domain or CC0 (see
// photos/CREDITS.md) and is read from photos/, so a run needs no network. Each one is cropped to
// its slot on the board and given the same light grade, so six photographs taken by different
// people in different places read as one film.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Picture } from "./art";

const folder = join(import.meta.dirname, "photos");

// A little less colour and contrast, and a touch warmer in the shadows.
const GRADE = "saturate(0.78) contrast(0.94) brightness(0.98) sepia(0.08)";

type Source = { file: string; width: number; height: number };

const SOURCES: Record<string, Source> = {
	"lighthouse-at-dawn": {
		file: "lighthouse-at-dawn.jpg",
		width: 1600,
		height: 1200,
	},
	"fresnel-lens": { file: "fresnel-lens.jpg", width: 1136, height: 793 },
	"lighthouse-at-low-tide": {
		file: "lighthouse-at-low-tide.jpg",
		width: 1141,
		height: 1522,
	},
	"lighthouse-stairs": {
		file: "lighthouse-stairs.jpg",
		width: 1600,
		height: 1200,
	},
	"lighthouse-at-night": {
		file: "lighthouse-at-night.jpg",
		width: 1600,
		height: 1068,
	},
	"woman-in-a-dark-coat": {
		file: "woman-in-a-dark-coat.jpg",
		width: 1280,
		height: 1736,
	},
	"lighthouse-keeper": {
		file: "lighthouse-keeper.jpg",
		width: 500,
		height: 688,
	},
	"surveyors-at-a-cairn": {
		file: "surveyors-at-a-cairn.jpg",
		width: 500,
		height: 406,
	},
	"keepers-kitchen": { file: "keepers-kitchen.jpg", width: 1600, height: 1055 },
};

// An SVG <image> of the photograph `source` covering the box (x, y, w, h), zoomed in by `zoom`,
// with the point (fx, fy) of the photograph (each from 0 to 1) kept as near the middle of the box
// as the edges allow. Clip it to the box where it sits inside a larger picture.
export function photoImage(
	source: string,
	box: { x: number; y: number; w: number; h: number },
	fx = 0.5,
	fy = 0.5,
	zoom = 1,
): string {
	const found = SOURCES[source];
	if (!found) throw new Error(`no photograph called ${source}`);
	const { file, width, height } = found;
	const { x, y, w, h } = box;
	const scale = Math.max(w / width, h / height) * zoom;
	const dw = width * scale;
	const dh = height * scale;
	const left = x + Math.min(0, Math.max(w - dw, w / 2 - fx * dw));
	const top = y + Math.min(0, Math.max(h - dh, h / 2 - fy * dh));
	const data = readFileSync(join(folder, file)).toString("base64");
	return `<image href="data:image/jpeg;base64,${data}" x="${left.toFixed(2)}" y="${top.toFixed(2)}" width="${dw.toFixed(2)}" height="${dh.toFixed(2)}" style="filter: ${GRADE}"/>`;
}

// The photograph `source` cut to a w by h slot, as a picture of its own.
export function photo(
	name: string,
	source: string,
	w: number,
	h: number,
	fx = 0.5,
	fy = 0.5,
	zoom = 1,
): Picture {
	return {
		name,
		w,
		h,
		svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${photoImage(source, { x: 0, y: 0, w, h }, fx, fy, zoom)}</svg>`,
	};
}
