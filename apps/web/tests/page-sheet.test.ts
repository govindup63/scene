import { describe, expect, it, vi } from "vitest";
import { formatStyles } from "../src/features/page/formatStyles";
import {
	arrangePage,
	MARGIN_WIDTH,
	placeSheet,
	readZoom,
	SCENES_WIDTH,
	SHEET_WIDTH,
	writeZoom,
} from "../src/features/page/sheet";

const fits = (stage: number, place: { scale: number; left: number }) =>
	place.left >= 0 && place.left + place.scale * SHEET_WIDTH <= stage;

describe("placeSheet", () => {
	it("centres a 100% sheet when there is room", () => {
		const place = placeSheet({ stage: 1200, marginOpen: false, zoom: "1" });
		expect(place.scale).toBe(1);
		expect(place.left).toBe((1200 - SHEET_WIDTH) / 2);
		expect(place.drawer).toBe(false);
	});

	it("scales a sheet down to fit instead of clipping it", () => {
		const place = placeSheet({ stage: 700, marginOpen: false, zoom: "1.5" });
		expect(place.scale).toBeLessThan(1);
		expect(fits(700, place)).toBe(true);
	});

	it("fills the width when asked to fit, up to 150%", () => {
		expect(
			placeSheet({ stage: 900, marginOpen: false, zoom: "fit" }).scale,
		).toBeCloseTo((900 - 48) / SHEET_WIDTH, 2);
		expect(
			placeSheet({ stage: 3000, marginOpen: false, zoom: "fit" }).scale,
		).toBe(1.5);
	});

	it("does not move the sheet when the margin opens and there is room beside it", () => {
		const closed = placeSheet({ stage: 1664, marginOpen: false, zoom: "1" });
		const open = placeSheet({ stage: 1664, marginOpen: true, zoom: "1" });
		expect(open).toEqual({ ...closed, drawer: false });
		expect(open.left + SHEET_WIDTH).toBeLessThanOrEqual(1664 - MARGIN_WIDTH);
	});

	it("centres the sheet beside the margin when it would run under it", () => {
		const open = placeSheet({ stage: 1184, marginOpen: true, zoom: "1" });
		const canvas = 1184 - MARGIN_WIDTH;
		expect(open.drawer).toBe(false);
		expect(open.scale).toBe(1);
		expect(open.left).toBe((canvas - SHEET_WIDTH) / 2);
	});

	it("shrinks the sheet beside the margin at 1280 wide rather than clipping it", () => {
		// 1280 less the scene list.
		const open = placeSheet({ stage: 1024, marginOpen: true, zoom: "1" });
		expect(open.drawer).toBe(false);
		expect(fits(1024 - MARGIN_WIDTH, open)).toBe(true);
	});

	it("lays the margin over the canvas as a drawer when docking would make the page too small", () => {
		// 1024 less the scene list.
		const open = placeSheet({ stage: 768, marginOpen: true, zoom: "1" });
		const closed = placeSheet({ stage: 768, marginOpen: false, zoom: "1" });
		expect(open.drawer).toBe(true);
		expect(open.scale).toBe(closed.scale);
		expect(open.left).toBe(closed.left);
	});
});

describe("arrangePage", () => {
	it("shows the scene list beside the sheet when there is room", () => {
		const page = arrangePage({
			row: 1265,
			scenesFit: true,
			marginOpen: true,
			zoom: "1",
		});
		expect(page.scenes).toBe(true);
		expect(page.drawer).toBe(false);
		expect(page).toMatchObject(
			placeSheet({ stage: 1265 - SCENES_WIDTH, marginOpen: true, zoom: "1" }),
		);
	});

	it("lets the margin take the scene list's place rather than cover the page", () => {
		const page = arrangePage({
			row: 1009,
			scenesFit: true,
			marginOpen: true,
			zoom: "1",
		});
		expect(page.scenes).toBe(false);
		expect(page.drawer).toBe(false);
		expect(page.left + page.scale * SHEET_WIDTH).toBeLessThanOrEqual(
			1009 - MARGIN_WIDTH,
		);
		expect(
			arrangePage({ row: 1009, scenesFit: true, marginOpen: false, zoom: "1" })
				.scenes,
		).toBe(true);
	});

	it("uses the drawer when even that leaves too little room", () => {
		const page = arrangePage({
			row: 800,
			scenesFit: false,
			marginOpen: true,
			zoom: "1",
		});
		expect(page.scenes).toBe(false);
		expect(page.drawer).toBe(true);
	});
});

describe("zoom preference", () => {
	it("is remembered on this device and falls back to 100%", () => {
		// Node's own localStorage shadows jsdom's and is unavailable without a storage file.
		const values = new Map<string, string>();
		vi.stubGlobal("localStorage", {
			getItem: (key: string) => values.get(key) ?? null,
			setItem: (key: string, value: string) => values.set(key, value),
		});
		expect(readZoom()).toBe("1");
		writeZoom("1.25");
		expect(readZoom()).toBe("1.25");
		localStorage.setItem("scene:page:zoom", "huge");
		expect(readZoom()).toBe("1");
	});
});

describe("formatStyles", () => {
	it("measures in units that follow the sheet's zoom", () => {
		const css = formatStyles();
		expect(css).not.toMatch(/\dpt|px|in;/);
		expect(css).toContain(
			'.script-page[data-format="film"] p[data-element="scene_heading"]{margin-left:0ch;max-width:60ch;margin-top:1em;',
		);
		// The first line of the script and of each new page sits on the top margin.
		expect(css).toContain(".page-break + p[data-element]{margin-top:0}");
	});
});
