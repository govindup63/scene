// Takes the screenshots in docs/assets from a running Scene, and renders the social preview.
//
//   bun run screenshots http://localhost:4441
//
// It starts nothing itself. Point it at an instance that is safe to write to (a fresh one is
// best): it signs up a throwaway account there and builds a sample project, "Low Tide". The
// script is imported through the interface; the charts on its boards are drawn by
// scripts/showcase/art.ts, the photographs come from scripts/showcase/photos/, and all of them
// are uploaded and placed on the boards at exact positions (scripts/showcase/layout.ts). Sign-up has to be open on that instance. See
// docs/development.md.
import { randomBytes } from "node:crypto";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import * as art from "./showcase/art";
import { writeBoard } from "./showcase/board";
import {
	BAND_PHOTOS,
	type Files,
	LOCATIONS_PHOTO,
	locationsBoard,
	MAIN,
	mainBoard,
} from "./showcase/layout";
import { photo } from "./showcase/photos";
import { toPalettePng } from "./showcase/png";
import { renderPictures } from "./showcase/render";
import { foghornWav } from "./showcase/sound";
import {
	CHARACTER_COLOURS,
	type CharacterName,
	PEOPLE,
	SCRIPT,
} from "./showcase/story";

// Playwright is a dependency of the web client, so it is loaded from there.
const require = createRequire(
	new URL("../apps/web/package.json", import.meta.url),
);
const { chromium } =
	require("@playwright/test") as typeof import("@playwright/test");

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const assets = join(root, "docs", "assets");
const baseUrl = (process.argv[2] ?? process.env.SCENE_URL ?? "").replace(
	/\/$/,
	"",
);
if (!/^https?:\/\//.test(baseUrl)) {
	console.error("Usage: bun run screenshots <base URL of a running Scene>");
	process.exit(1);
}

const VIEWPORT = { width: 1440, height: 900 };
const password = randomBytes(18).toString("base64url");
const email = `screenshots-${randomBytes(4).toString("hex")}@scene.test`;

const projectsToList: [string, string][] = [
	["The Quiet Hours", "audio"],
	["Room Without a Door", "stage"],
	["Night Shift, Episode 3", "tv"],
];

// The colour a character's frame and avatar get, worked out from the character's id the way
// apps/web/src/components/Avatar.tsx does.
const PEOPLE_COLOURS = [
	"Blue",
	"Pink",
	"Yellow",
	"Green",
	"Goldenrod",
	"Salmon",
	"Cherry",
];
function colourOfId(id: string): string {
	let hash = 5381;
	for (let i = 0; i < id.length; i++)
		hash = ((hash << 5) + hash + id.charCodeAt(i)) | 0;
	return PEOPLE_COLOURS[Math.abs(hash) % PEOPLE_COLOURS.length] ?? "Blue";
}

function board(page: Page) {
	return page.getByRole("application", { name: "Board" });
}

async function saved(page: Page) {
	await page.getByText("Saved", { exact: true }).first().waitFor();
}

// The board's pan and zoom, read from React Flow's viewport transform.
async function view(page: Page) {
	const box = await board(page).boundingBox();
	if (!box) throw new Error("board not on screen");
	const transform = await page
		.locator(".react-flow__viewport")
		.evaluate((el) => getComputedStyle(el).transform);
	const [zoom = 1, , , , tx = 0, ty = 0] = (
		transform.match(/-?[\d.]+/g) ?? []
	).map(Number);
	return { box, zoom, tx, ty };
}

// Scrolls the board until the board point (x, y) is at the centre of the view.
async function panTo(page: Page, x: number, y: number) {
	for (let attempt = 0; attempt < 12; attempt++) {
		const v = await view(page);
		const cx = (v.box.width / 2 - v.tx) / v.zoom;
		const cy = (v.box.height / 2 - v.ty) / v.zoom;
		const dx = (x - cx) * v.zoom;
		const dy = (y - cy) * v.zoom;
		if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
		await page.mouse.move(
			v.box.x + v.box.width / 2,
			v.box.y + v.box.height / 2,
		);
		// React Flow pans half the wheel's distance.
		await page.mouse.wheel(dx * 2, dy * 2);
		await page.waitForTimeout(150);
	}
	throw new Error(`could not pan to ${x}, ${y}`);
}

// Waits until every picture on the screen has loaded and every sound card shows its length,
// which it does once its waveform is drawn.
async function boardSettled(page: Page) {
	await board(page).waitFor();
	await saved(page);
	await page.waitForFunction(() =>
		[...document.images].every(
			(image) => image.complete && image.naturalWidth > 0,
		),
	);
	const sounds = page.locator(".react-flow__node-audio");
	for (let i = 0; i < (await sounds.count()); i++)
		await sounds
			.nth(i)
			.getByText(/0:0[1-9]/)
			.waitFor();
	await page.waitForTimeout(400);
}

async function setTheme(context: BrowserContext, theme: "light" | "dark") {
	await context.addInitScript((value) => {
		localStorage.setItem("scene:theme", value);
	}, theme);
}

// Saves the window as docs/assets/<name>.png, or as <name>.webp when it shows photographs.
async function shoot(
	page: Page,
	name: string,
	{ height = VIEWPORT.height, photographs = false } = {},
) {
	// Nothing mid-transition, no pointer resting on a control.
	await page.mouse.move(VIEWPORT.width - 2, VIEWPORT.height / 2);
	await page.waitForTimeout(700);
	const png = await page.screenshot({
		animations: "disabled",
		caret: "initial",
		clip: { x: 0, y: 0, width: VIEWPORT.width, height },
	});
	const file = `${name}.${photographs ? "webp" : "png"}`;
	const path = join(assets, file);
	writeFileSync(
		path,
		photographs ? await toWebp(page, png) : toPalettePng(png),
	);
	console.log(`${file}  ${Math.round(statSync(path).size / 1024)} KB`);
}

// Encodes a PNG as WebP with Chromium's own encoder, in a blank page of the same browser.
async function toWebp(page: Page, png: Buffer) {
	const blank = await page.context().newPage();
	const base64 = await blank.evaluate(async (source) => {
		const bytes = Uint8Array.from(atob(source), (c) => c.charCodeAt(0));
		const bitmap = await createImageBitmap(
			new Blob([bytes], { type: "image/png" }),
		);
		const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
		canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
		const blob = await canvas.convertToBlob({
			type: "image/webp",
			quality: 0.92,
		});
		const out = new Uint8Array(await blob.arrayBuffer());
		let text = "";
		for (let i = 0; i < out.length; i += 0x8000)
			text += String.fromCharCode(...out.subarray(i, i + 0x8000));
		return btoa(text);
	}, png.toString("base64"));
	await blank.close();
	return Buffer.from(base64, "base64");
}

async function send(
	context: BrowserContext,
	method: string,
	path: string,
	data?: unknown,
) {
	const response = await context.request.fetch(`${baseUrl}${path}`, {
		method,
		headers: { origin: baseUrl },
		data,
	});
	if (!response.ok())
		throw new Error(
			`${method} ${path}: ${response.status()} ${await response.text()}`,
		);
	return response.status() === 204 ? null : await response.json();
}

async function upload(
	context: BrowserContext,
	projectId: string,
	name: string,
	mimeType: string,
	buffer: Buffer,
) {
	const response = await context.request.post(
		`${baseUrl}/api/projects/${projectId}/files`,
		{
			headers: { origin: baseUrl },
			multipart: { file: { name, mimeType, buffer } },
		},
	);
	if (!response.ok())
		throw new Error(
			`upload ${name}: ${response.status()} ${await response.text()}`,
		);
	const { file } = await response.json();
	return { fileId: file.id as string, fileName: name, mime: mimeType };
}

// Makes a character whose id gives it the colour the story asks for, so the frames, avatars,
// and charts agree. Ids are random, so it takes a few tries.
async function addCharacter(
	context: BrowserContext,
	projectId: string,
	boardId: string,
	name: CharacterName,
) {
	for (let attempt = 0; attempt < 80; attempt++) {
		const { character } = await send(
			context,
			"POST",
			`/api/projects/${projectId}/characters`,
			{ name, boardId },
		);
		if (colourOfId(character.id) === CHARACTER_COLOURS[name])
			return character.id as string;
		await send(context, "DELETE", `/api/characters/${character.id}`);
	}
	throw new Error(`no ${CHARACTER_COLOURS[name]} id for ${name}`);
}

async function buildProject(browser: Browser) {
	const context = await browser.newContext({
		baseURL: baseUrl,
		viewport: VIEWPORT,
		deviceScaleFactor: 2,
		reducedMotion: "reduce",
	});
	await setTheme(context, "light");
	await send(context, "POST", "/api/auth/sign-up/email", {
		name: "Ines Calloway",
		email,
		password,
	});
	for (const [name, format] of projectsToList)
		await send(context, "POST", "/api/projects", { name, format });
	// One project someone else owns, shared with this account as an editor.
	const colleague = await browser.newContext({ baseURL: baseUrl });
	await send(colleague, "POST", "/api/auth/sign-up/email", {
		name: "Dev Okafor",
		email: `screenshots-${randomBytes(4).toString("hex")}@scene.test`,
		password,
	});
	const shared = await send(colleague, "POST", "/api/projects", {
		name: "The Salt Road",
		format: "film",
	});
	const invitation = await send(
		colleague,
		"POST",
		`/api/projects/${shared.project.id}/invitations`,
		{ role: "editor" },
	);
	await colleague.close();
	await send(
		context,
		"POST",
		`/api/invitations/${invitation.url.split("/").pop()}/accept`,
	);
	const { project } = await send(context, "POST", "/api/projects", {
		name: "Low Tide",
		format: "film",
	});
	const projectId: string = project.id;
	const page = await context.newPage();

	// The script, imported from Fountain through the Export menu.
	await page.goto(`/p/${projectId}/script`);
	await page.getByLabel("Script", { exact: true }).waitFor();
	await page
		.locator("footer")
		.getByRole("status")
		.filter({ hasText: "Saved" })
		.waitFor();
	await page.getByRole("button", { name: "Export", exact: true }).click();
	const choosing = page.waitForEvent("filechooser");
	await page.getByRole("menuitem", { name: "Import Fountain…" }).click();
	await (await choosing).setFiles({
		name: "low-tide.fountain",
		mimeType: "text/plain",
		buffer: Buffer.from(SCRIPT),
	});
	await page.getByRole("button", { name: "Replace script" }).click();
	await page
		.locator("footer")
		.getByRole("status")
		.filter({ hasText: "Saved" })
		.waitFor();

	// Each scene's length as the scene list gives it, for the charts.
	const headings = SCRIPT.split("\n").filter((line) =>
		/^(INT|EXT)\./.test(line),
	);
	await page
		.getByRole("button", { name: new RegExp(`^Scene ${headings.length}, `) })
		.waitFor();
	const facts: art.SceneFacts[] = [];
	for (const [i, heading] of headings.entries()) {
		const label =
			(await page
				.getByRole("button", { name: new RegExp(`^Scene ${i + 1}, `) })
				.getAttribute("aria-label")) ?? "";
		const length = label.match(/, ((\d+) )?((\d)\/8 )?pages?$/);
		if (!length) throw new Error(`no length in "${label}"`);
		facts.push({
			heading,
			eighths: Number(length[2] ?? 0) * 8 + Number(length[4] ?? 0),
		});
	}

	// The pictures, drawn and uploaded, and the sound.
	const pictures = [
		art.tensionChart(facts),
		art.colourScript(facts),
		art.relationships(),
		art.plan(),
		...PEOPLE.map(({ name, portrait }) =>
			photo(
				`portrait-${name.toLowerCase()}`,
				portrait.photo,
				134,
				178,
				portrait.fx,
				portrait.fy,
				portrait.zoom,
			),
		),
		...BAND_PHOTOS.map(({ name, w, fx, fy }) =>
			photo(name, name, w, MAIN.band.h, fx, fy),
		),
		photo(
			LOCATIONS_PHOTO.name,
			LOCATIONS_PHOTO.source,
			LOCATIONS_PHOTO.w,
			LOCATIONS_PHOTO.h,
			LOCATIONS_PHOTO.fx,
			LOCATIONS_PHOTO.fy,
		),
	];
	const rendered = await renderPictures(browser, pictures);
	const files: Files = {};
	for (const [name, buffer] of rendered)
		files[name] = await upload(
			context,
			projectId,
			`${name}.png`,
			"image/png",
			buffer,
		);
	files.foghorn = await upload(
		context,
		projectId,
		"foghorn.wav",
		"audio/wav",
		foghornWav(),
	);

	// The boards: "Low Tide" with everything on it, and "Locations".
	const { boards } = await send(
		context,
		"GET",
		`/api/projects/${projectId}/boards`,
	);
	const desk = boards[0];
	await send(context, "PATCH", `/api/boards/${desk.id}`, { name: "Low Tide" });
	const { board: locations } = await send(
		context,
		"POST",
		`/api/projects/${projectId}/boards`,
		{ name: "Locations" },
	);
	const characters = {} as Record<CharacterName, string>;
	for (const name of ["Nell", "August", "Tomas"] as const)
		characters[name] = await addCharacter(context, projectId, desk.id, name);

	const cookie = (await context.cookies(baseUrl))
		.map(({ name, value }) => `${name}=${value}`)
		.join("; ");
	const main = mainBoard(files, characters, facts);
	await writeBoard(baseUrl, cookie, desk.id, main.items, main.arrows);
	const place = locationsBoard(files);
	await writeBoard(baseUrl, cookie, locations.id, place.items, place.arrows);

	// Opening the board as an editor decodes the sound and saves its waveform.
	await page.goto(`/p/${projectId}/desk/${desk.id}`);
	await boardSettled(page);
	await context.close();
	return { projectId, deskId: desk.id as string };
}

async function takeScreenshots(
	browser: Browser,
	{ projectId, deskId }: { projectId: string; deskId: string },
) {
	for (const theme of ["light", "dark"] as const) {
		const context = await browser.newContext({
			baseURL: baseUrl,
			viewport: VIEWPORT,
			deviceScaleFactor: 2,
			reducedMotion: "reduce",
		});
		await setTheme(context, theme);
		await send(context, "POST", "/api/auth/sign-in/email", { email, password });
		const page = await context.newPage();

		if (theme === "light") {
			await page.goto("/");
			await page.getByRole("link", { name: "Low Tide" }).waitFor();
			// The list is short, so only the top of the window.
			await shoot(page, "projects-light", { height: 520 });
		}

		// The script at the kitchen scene, with the caret after a line of dialogue.
		await page.goto(`/p/${projectId}/script`);
		const editor = page.getByLabel("Script", { exact: true });
		await editor.waitFor();
		await page
			.locator("footer")
			.getByRole("status")
			.filter({ hasText: "Saved" })
			.waitFor();
		const heading = editor.locator("p[data-element]", {
			hasText: "INT. KEEPER'S COTTAGE - KITCHEN - NIGHT",
		});
		const line = editor.locator("p[data-element]", {
			hasText: "Mr Reyes measures things.",
		});
		await line.click();
		await page.keyboard.press(
			process.platform === "darwin" ? "Meta+ArrowRight" : "End",
		);
		if (theme === "dark") {
			await page.getByRole("button", { name: "Margin" }).click();
			const margin = page.getByRole("complementary", { name: "Margin" });
			await margin
				.getByRole("region", { name: "TOMAS" })
				.getByRole("img")
				.waitFor();
			await page.waitForFunction(() =>
				[...document.images].every(
					(image) => image.complete && image.naturalWidth > 0,
				),
			);
		}
		await page.waitForTimeout(500);
		// Put the scene heading at the top of the view, where the blank line above it falls just
		// outside, so no line is cut in half.
		await heading.evaluate((el) => {
			const canvas = el.closest(".page-canvas");
			if (!canvas) throw new Error("no page canvas");
			const offset =
				el.getBoundingClientRect().top - canvas.getBoundingClientRect().top;
			canvas.scrollTop += offset - 12;
		});
		await shoot(page, `script-${theme}`);

		if (theme === "light") {
			await page.keyboard.press("ControlOrMeta+Shift+F");
			await page.waitForTimeout(400);
			await shoot(page, "focus-light");
			await page.keyboard.press("Escape");
		}

		// The whole wall, as the board opens: fitted to the window.
		await page.goto(`/p/${projectId}/desk/${deskId}`);
		await boardSettled(page);
		await page.getByRole("button", { name: "Fit everything in view" }).click();
		await page.waitForTimeout(400);
		await shoot(page, `desk-${theme}`, { photographs: true });

		if (theme === "light") {
			// Closer in, one step out from 100% with the boards list hidden: August's and
			// Tomas's frames with their portraits, the sound, and the row of photographs, with
			// empty board under the photographs where the tools float.
			await page.getByRole("button", { name: "Hide boards" }).click();
			await page.getByRole("button", { name: "Reset zoom to 100%" }).click();
			await page.getByRole("button", { name: "Zoom out" }).click();
			await page.waitForTimeout(400);
			await panTo(page, 1250, 790);
			await page.waitForFunction(() =>
				[...document.images].every(
					(image) => image.complete && image.naturalWidth > 0,
				),
			);
			await shoot(page, "desk-detail-light", { photographs: true });

			// The same board read as a document.
			await page.getByRole("button", { name: "Show boards" }).click();
			await page.getByRole("radio", { name: "Document" }).click();
			await page.waitForFunction(() =>
				[...document.images].every(
					(image) => image.complete && image.naturalWidth > 0,
				),
			);
			await shoot(page, "desk-document-light", { photographs: true });
		}
		await context.close();
	}
}

// The 1280 by 640 card GitHub shows when the repository is linked.
async function socialPreview(browser: Browser) {
	const page = await browser.newPage({
		viewport: { width: 1280, height: 640 },
		deviceScaleFactor: 1,
	});
	await page.goto(`file://${join(root, "scripts", "social-preview.html")}`);
	await page.waitForLoadState("networkidle");
	await page.evaluate(() => document.fonts.ready);
	const path = join(assets, "social-preview.png");
	await page.screenshot({ path });
	console.log(
		`social-preview.png  ${Math.round(statSync(path).size / 1024)} KB`,
	);
	await page.close();
}

mkdirSync(assets, { recursive: true });
const browser = await chromium.launch();
try {
	const built = await buildProject(browser);
	await takeScreenshots(browser, built);
	await socialPreview(browser);
} catch (error) {
	if (process.env.SCREENSHOT_DEBUG)
		for (const context of browser.contexts())
			for (const page of context.pages())
				await page.screenshot({ path: process.env.SCREENSHOT_DEBUG });
	throw error;
} finally {
	await browser.close();
}
