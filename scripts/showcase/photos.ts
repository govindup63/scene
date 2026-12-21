// The mood photographs on the "Low Tide" boards. Each is public domain or CC0 (see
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
	"keepers-kitchen": { file: "keepers-kitchen.jpg", width: 1600, height: 1055 },
};

// The photograph `source` cut to a w by h slot, covering it, with the point (fx, fy) of the
// photograph (each from 0 to 1) kept as near the middle of the slot as the edges allow.
export function photo(
	name: string,
	source: keyof typeof SOURCES,
	w: number,
	h: number,
	fx = 0.5,
	fy = 0.5,
): Picture {
	const { file, width, height } = SOURCES[source] as Source;
	const scale = Math.max(w / width, h / height);
	const dw = width * scale;
	const dh = height * scale;
	const x = Math.min(0, Math.max(w - dw, w / 2 - fx * dw));
	const y = Math.min(0, Math.max(h - dh, h / 2 - fy * dh));
	const data = readFileSync(join(folder, file)).toString("base64");
	return {
		name,
		w,
		h,
		svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><image href="data:image/jpeg;base64,${data}" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${dw.toFixed(2)}" height="${dh.toFixed(2)}" style="filter: ${GRADE}"/></svg>`,
	};
}
