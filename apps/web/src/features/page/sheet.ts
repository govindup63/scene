import { useCallback, useState } from "react";

// A Letter sheet at 100%: 8.5 in at 96 CSS pixels to the inch.
export const SHEET_WIDTH = 816;
// The canvas kept clear on each side of the sheet.
export const SHEET_GUTTER = 24;
// The margin panel beside the page, and the scene list on the other side.
export const MARGIN_WIDTH = 288;
export const SCENES_WIDTH = 256;
// Below this the margin stops taking room from the page and lies over it as a drawer.
const MIN_DOCKED_SCALE = 0.75;
const MAX_SCALE = 1.5;

export const ZOOM_CHOICES = ["fit", "1", "1.25", "1.5"] as const;
export type ZoomChoice = (typeof ZOOM_CHOICES)[number];

export const ZOOM_LABELS: Record<ZoomChoice, string> = {
	fit: "Fit",
	"1": "100%",
	"1.25": "125%",
	"1.5": "150%",
};

export interface SheetPlace {
	scale: number;
	// From the left edge of the canvas, in pixels.
	left: number;
	// The margin lies over the canvas instead of beside it.
	drawer: boolean;
}

function scaleFor(room: number, zoom: ZoomChoice): number {
	const fit = Math.max(room - 2 * SHEET_GUTTER, 0) / SHEET_WIDTH;
	const scale = Math.min(zoom === "fit" ? MAX_SCALE : Number(zoom), fit);
	return Math.floor(scale * 1000) / 1000;
}

function centred(room: number, scale: number): SheetPlace {
	return { scale, left: (room - scale * SHEET_WIDTH) / 2, drawer: false };
}

// Where the sheet goes in `stage`, the width between the scene list and the window's edge. The
// sheet is centred and scaled down to fit, never clipped. Opening the margin leaves it where it
// was if it still clears the margin; otherwise it is centred in the room left beside the margin,
// unless that would make it too small to read, when the margin becomes a drawer.
export function placeSheet({
	stage,
	marginOpen,
	zoom,
}: {
	stage: number;
	marginOpen: boolean;
	zoom: ZoomChoice;
}): SheetPlace {
	const closed = centred(stage, scaleFor(stage, zoom));
	if (!marginOpen) return closed;
	const canvas = stage - MARGIN_WIDTH;
	const scale = scaleFor(canvas, zoom);
	if (scale < MIN_DOCKED_SCALE && scale < closed.scale) {
		return { ...closed, drawer: true };
	}
	const clear =
		closed.left + closed.scale * SHEET_WIDTH <= canvas - SHEET_GUTTER;
	if (scale === closed.scale && clear) return closed;
	return centred(canvas, scale);
}

// The Page's columns in `row`, the width below the toolbar's row: the scene list if it fits
// (`scenesFit` is false on narrow windows and in focus mode), and the sheet. When the margin
// opens and all three do not fit, the margin takes the scene list's place until it closes,
// so it never has to lie over the page; the drawer is left for windows narrower than that.
export function arrangePage({
	row,
	scenesFit,
	marginOpen,
	zoom,
}: {
	row: number;
	scenesFit: boolean;
	marginOpen: boolean;
	zoom: ZoomChoice;
}): SheetPlace & { scenes: boolean } {
	if (!scenesFit) {
		return { ...placeSheet({ stage: row, marginOpen, zoom }), scenes: false };
	}
	const beside = placeSheet({ stage: row - SCENES_WIDTH, marginOpen, zoom });
	if (!beside.drawer) return { ...beside, scenes: true };
	const instead = placeSheet({ stage: row, marginOpen, zoom });
	return instead.drawer
		? { ...beside, scenes: true }
		: { ...instead, scenes: false };
}

function readPreference(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

function writePreference(key: string, value: string) {
	try {
		localStorage.setItem(key, value);
	} catch {
		// Not remembering is fine.
	}
}

const ZOOM_KEY = "scene:page:zoom";
const WHITE_PAGE_KEY = "scene:page:white-page";

export function readZoom(): ZoomChoice {
	const value = readPreference(ZOOM_KEY);
	return ZOOM_CHOICES.includes(value as ZoomChoice)
		? (value as ZoomChoice)
		: "1";
}

export function writeZoom(zoom: ZoomChoice) {
	writePreference(ZOOM_KEY, zoom);
}

// The page's zoom, remembered on this device.
export function useZoom(): [ZoomChoice, (zoom: ZoomChoice) => void] {
	const [zoom, setZoom] = useState(readZoom);
	const choose = useCallback((next: ZoomChoice) => {
		writeZoom(next);
		setZoom(next);
	}, []);
	return [zoom, choose];
}

// "White page in dark theme", remembered on this device. Off means dark paper.
export function useWhitePage(): [boolean, () => void] {
	const [white, setWhite] = useState(
		() => readPreference(WHITE_PAGE_KEY) === "on",
	);
	const toggle = useCallback(() => {
		setWhite((current) => {
			writePreference(WHITE_PAGE_KEY, current ? "off" : "on");
			return !current;
		});
	}, []);
	return [white, toggle];
}
