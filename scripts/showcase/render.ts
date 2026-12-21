// Turns the SVG pictures into PNG files, in the fonts the app bundles, at twice their size on the
// board so they stay sharp when the board is zoomed in.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Browser } from "@playwright/test";
import type { Picture } from "./art";

const fonts = join(
	import.meta.dirname,
	"..",
	"..",
	"apps",
	"web",
	"node_modules",
	"@fontsource",
);

function face(family: string, weight: number, file: string) {
	return `@font-face { font-family: "${family}"; font-weight: ${weight}; src: url("data:font/woff2;base64,${readFileSync(join(fonts, file)).toString("base64")}") format("woff2"); }`;
}

const FONT_FACES = [
	face(
		"IBM Plex Sans",
		400,
		"ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2",
	),
	face(
		"IBM Plex Sans",
		500,
		"ibm-plex-sans/files/ibm-plex-sans-latin-500-normal.woff2",
	),
	face(
		"IBM Plex Sans",
		600,
		"ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2",
	),
	face(
		"Courier Prime",
		400,
		"courier-prime/files/courier-prime-latin-400-normal.woff2",
	),
].join("\n");

export async function renderPictures(
	browser: Browser,
	pictures: Picture[],
	scale = 2,
): Promise<Map<string, Buffer>> {
	const page = await browser.newPage({ deviceScaleFactor: scale });
	const rendered = new Map<string, Buffer>();
	for (const picture of pictures) {
		await page.setViewportSize({ width: picture.w, height: picture.h });
		await page.setContent(
			`<!doctype html><html><head><style>${FONT_FACES} html, body { margin: 0; } svg { display: block; }</style></head><body>${picture.svg}</body></html>`,
		);
		await page.evaluate(async () => {
			await Promise.all(
				[
					'400 12px "IBM Plex Sans"',
					'500 12px "IBM Plex Sans"',
					'600 12px "IBM Plex Sans"',
					'400 12px "Courier Prime"',
				].map((font) => document.fonts.load(font)),
			);
			await document.fonts.ready;
		});
		rendered.set(
			picture.name,
			await page.screenshot({
				clip: { x: 0, y: 0, width: picture.w, height: picture.h },
			}),
		);
	}
	await page.close();
	return rendered;
}
