// Takes the screenshots in docs/assets from a running Scene, and renders the social preview.
//
//   bun run screenshots http://localhost:4441
//
// It starts nothing itself. Point it at an instance that is safe to write to (a fresh one is
// best): it signs up a throwaway account there and builds a sample project through the
// interface. Sign-up has to be open on that instance. See docs/development.md.
import { randomBytes } from "node:crypto";
import { mkdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Browser, BrowserContext, Locator, Page } from "@playwright/test";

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

const SCRIPT = `Title: Low Tide
Credit: Written by
Author: Ines Calloway
Draft date: 20 December 2026
Contact:
    ines@example.com

FADE IN:

EXT. BRANNOCK POINT LIGHTHOUSE - DAWN

A white tower on a black rock, the sea pulled far back from it. Weed, puddles, a rusted chain running out to nothing.

NELL ASHBY (34), a coat too thin for the wind, crosses the wet sand with a holdall. She stops at the bottom of the steps and looks up.

The lamp turns. Once. Twice. Then it stutters and goes dark.

NELL
Of course it does.

INT. LIGHTHOUSE - LAMP ROOM - CONTINUOUS

Brass, glass, and a smell of paraffin. AUGUST ASHBY (68), in a cardigan buttoned wrong, is on his knees with a screwdriver in the guts of the lamp.

He does not turn around.

AUGUST
You're early.

NELL
You said the funeral was Thursday.

AUGUST
It is Thursday. You're early for the lamp.

She sets the holdall down. Looks at the cold lens, taller than she is.

NELL
Dad. Whose funeral?

AUGUST
(tapping the lamp)
Hers. The Board writes in March. After that a box on a pole does her job, and nobody climbs these stairs again.

He finally looks at her.

AUGUST (CONT'D)
I thought you'd want to see her go out properly.

The lamp clicks, hums, and catches. Light swings across both their faces.

EXT. CAUSEWAY - DAY

A narrow road of stones across the sand, already shining at the edges. A mud-spattered estate car sits nose-down in a puddle, one wheel spinning.

TOMAS REYES (40s), a surveyor's tripod over one shoulder and a folder of drawings under the other, climbs out into water up to his ankles.

Nell watches from the rocks, arms folded.

TOMAS
Is it always this fast?

NELL
Twice a day. Since before you were born.

TOMAS
The tables said I had until two.

NELL
The tables are written by people who live inland.

He looks back at the car. The sea has reached the rear bumper.

TOMAS
I'm here about the light.

NELL
I know what you're here about.

She takes the tripod off his shoulder without asking and starts back towards the tower.

NELL (CONT'D)
Leave the car. It'll still be there at six. Mostly.

INT. KEEPER'S COTTAGE - KITCHEN - NIGHT

A low room built around a black range. Three plates, one of them chipped. The foghorn sounds outside, long and low, every thirty seconds.

August ladles stew. Tomas sits very straight, his drawings on the chair beside him.

AUGUST
Mr Reyes measures things.

TOMAS
Distances, mostly. Sight lines. Where a light needs to be seen from.

AUGUST
From the sea.

TOMAS
From a satellite, these days.

Nell puts a glass of water in front of Tomas a little harder than she needs to.

NELL
He wants to know where to put the pole.

AUGUST
(mild)
Nell.

NELL
It's all right. He's honest about it. That's more than the letter was.

The foghorn sounds. Nobody speaks until it ends.

TOMAS
(quietly)
I grew up in a town with a light like this one. They switched it to automatic when I was nine.

AUGUST
And?

TOMAS
And it never missed a night. I hated it for that.

August looks at him for a long moment, then pushes the bread across the table.

EXT. LIGHTHOUSE - GALLERY - NIGHT

Wind. The beam sweeps over black water, finds the causeway, finds the drowned estate car, moves on.

Nell and August stand at the rail.

NELL
You could have sent the letter to me. I'd have fought it.

AUGUST
I know. That's why I didn't.

NELL
So what was I for?

AUGUST
(beat)
Someone has to know how she's lit. After.

He takes her hand and puts the brass key to the lamp room in it.

The light comes round again.

CUT TO:
`;

const projectsToList: [string, string][] = [
	["The Quiet Hours", "audio"],
	["Room Without a Door", "stage"],
	["Night Shift, Episode 3", "tv"],
];

// A 16-bit mono WAV of foghorn-like blasts: low tones that swell and fade, with gaps between.
function foghornWav(): Buffer {
	const rate = 22050;
	const seconds = 7;
	const samples = rate * seconds;
	const data = Buffer.alloc(samples * 2);
	const blasts = [
		[0.2, 1.6],
		[2.2, 0.7],
		[3.3, 2.4],
		[6.0, 0.6],
	];
	for (let i = 0; i < samples; i++) {
		const t = i / rate;
		let value = 0;
		for (const [start = 0, length = 0] of blasts) {
			const local = t - start;
			if (local < 0 || local > length) continue;
			const envelope =
				Math.min(1, local / 0.15) * Math.min(1, (length - local) / 0.35);
			const wobble = 0.75 + 0.25 * Math.sin(2 * Math.PI * 3.1 * t);
			value +=
				envelope *
				wobble *
				(0.6 * Math.sin(2 * Math.PI * 110 * t) +
					0.3 * Math.sin(2 * Math.PI * 220 * t) +
					0.1 * Math.sin(2 * Math.PI * 330 * t));
		}
		value += (Math.random() - 0.5) * 0.04;
		data.writeInt16LE(
			Math.round(Math.max(-1, Math.min(1, value)) * 26000),
			i * 2,
		);
	}
	const header = Buffer.alloc(44);
	header.write("RIFF", 0, "ascii");
	header.writeUInt32LE(36 + data.length, 4);
	header.write("WAVE", 8, "ascii");
	header.write("fmt ", 12, "ascii");
	header.writeUInt32LE(16, 16);
	header.writeUInt16LE(1, 20);
	header.writeUInt16LE(1, 22);
	header.writeUInt32LE(rate, 24);
	header.writeUInt32LE(rate * 2, 28);
	header.writeUInt16LE(2, 32);
	header.writeUInt16LE(16, 34);
	header.write("data", 36, "ascii");
	header.writeUInt32LE(data.length, 40);
	return Buffer.concat([header, data]);
}

// Draws a picture on a canvas in the page and returns it as PNG bytes.
async function drawPng(
	page: Page,
	kind:
		| "seascape"
		| "portrait-nell"
		| "portrait-august"
		| "portrait-tomas"
		| "causeway",
): Promise<Buffer> {
	const dataUrl = await page.evaluate((kind) => {
		const canvas = document.createElement("canvas");
		const portrait = kind.startsWith("portrait");
		canvas.width = portrait ? 172 : 320;
		canvas.height = portrait ? 216 : 220;
		const c = canvas.getContext("2d");
		if (!c) throw new Error("no canvas");
		const w = canvas.width;
		const h = canvas.height;
		// A seeded random, so the pictures are the same on every run.
		let seed = kind.length * 9973;
		const random = () => {
			seed = (seed * 16807) % 2147483647;
			return seed / 2147483647;
		};
		if (kind === "seascape" || kind === "causeway") {
			const sky = c.createLinearGradient(0, 0, 0, h * 0.62);
			sky.addColorStop(0, kind === "seascape" ? "#2b3440" : "#8d98a3");
			sky.addColorStop(1, kind === "seascape" ? "#9aa3a8" : "#d9d6cc");
			c.fillStyle = sky;
			c.fillRect(0, 0, w, h);
			const horizon = h * 0.62;
			const sea = c.createLinearGradient(0, horizon, 0, h);
			sea.addColorStop(0, kind === "seascape" ? "#3c4a52" : "#7d8a8c");
			sea.addColorStop(1, kind === "seascape" ? "#161c21" : "#5b5f55");
			c.fillStyle = sea;
			c.fillRect(0, horizon, w, h - horizon);
			c.strokeStyle = "rgba(255,255,255,0.12)";
			for (let i = 0; i < 70; i++) {
				const y = horizon + 6 + random() * (h - horizon - 6);
				const x = random() * w;
				c.beginPath();
				c.moveTo(x, y);
				c.lineTo(x + 10 + random() * 30, y);
				c.stroke();
			}
			if (kind === "seascape") {
				// A rock and a tower, with the beam out to the left.
				c.fillStyle = "#0f1317";
				c.beginPath();
				c.moveTo(w * 0.52, horizon + 10);
				c.quadraticCurveTo(w * 0.66, horizon - 34, w * 0.86, horizon + 12);
				c.closePath();
				c.fill();
				c.fillStyle = "#e9e6dc";
				c.beginPath();
				c.moveTo(w * 0.665, horizon - 20);
				c.lineTo(w * 0.705, horizon - 20);
				c.lineTo(w * 0.697, h * 0.24);
				c.lineTo(w * 0.673, h * 0.24);
				c.closePath();
				c.fill();
				c.fillStyle = "#1c2126";
				c.fillRect(w * 0.668, h * 0.2, w * 0.034, h * 0.04);
				c.fillStyle = "#ffe9a0";
				c.fillRect(w * 0.674, h * 0.205, w * 0.022, h * 0.03);
				c.fillStyle = "rgba(255, 236, 170, 0.28)";
				c.beginPath();
				c.moveTo(w * 0.676, h * 0.22);
				c.lineTo(0, h * 0.1);
				c.lineTo(0, h * 0.3);
				c.closePath();
				c.fill();
			} else {
				// A line of stones out to the tower, and a car in the water.
				c.fillStyle = "#4c4a43";
				for (let i = 0; i < 40; i++) {
					const p = i / 40;
					const x = w * (0.05 + p * 0.75);
					const y = h - p * (h - horizon) * 0.95;
					c.beginPath();
					c.ellipse(x, y, 8 * (1 - p * 0.7), 2.5 * (1 - p * 0.7), 0, 0, 7);
					c.fill();
				}
				c.fillStyle = "#e9e6dc";
				c.fillRect(w * 0.79, horizon - 30, 5, 30);
				c.fillStyle = "#2a2c2e";
				c.fillRect(w * 0.3, h * 0.78, 45, 15);
				c.fillRect(w * 0.3 + 8, h * 0.78 - 9, 28, 10);
			}
		} else {
			// A portrait in the style of a pencil sketch on grey paper.
			c.fillStyle =
				kind === "portrait-nell"
					? "#d8d4ca"
					: kind === "portrait-august"
						? "#cfd2d4"
						: "#d6cfc6";
			c.fillRect(0, 0, w, h);
			c.strokeStyle = "rgba(40,40,40,0.35)";
			for (let i = 0; i < 220; i++) {
				const x = random() * w;
				const y = random() * h;
				c.beginPath();
				c.moveTo(x, y);
				c.lineTo(x + 4, y + 4);
				c.stroke();
			}
			c.fillStyle = "#33312d";
			c.beginPath();
			c.ellipse(w / 2, h * 0.4, w * 0.2, h * 0.2, 0, 0, 7);
			c.fill();
			c.beginPath();
			c.moveTo(w * 0.12, h);
			c.quadraticCurveTo(w / 2, h * 0.52, w * 0.88, h);
			c.fill();
			if (kind === "portrait-nell") {
				c.beginPath();
				c.moveTo(w * 0.28, h * 0.42);
				c.quadraticCurveTo(w / 2, h * 0.08, w * 0.74, h * 0.46);
				c.lineTo(w * 0.78, h * 0.68);
				c.lineTo(w * 0.22, h * 0.66);
				c.closePath();
				c.fill();
			} else if (kind === "portrait-tomas") {
				c.fillRect(w * 0.29, h * 0.2, w * 0.42, h * 0.1);
			} else {
				c.fillStyle = "#8a8780";
				c.beginPath();
				c.ellipse(w / 2, h * 0.27, w * 0.17, h * 0.07, 0, Math.PI, 0);
				c.fill();
			}
		}
		return canvas.toDataURL("image/png");
	}, kind);
	return Buffer.from(dataUrl.split(",")[1] ?? "", "base64");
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

// A point on the board, in board units, as a point on the screen.
async function toScreen(page: Page, x: number, y: number) {
	const v = await view(page);
	return { x: v.box.x + v.tx + x * v.zoom, y: v.box.y + v.ty + y * v.zoom };
}

async function toBoard(page: Page, x: number, y: number) {
	const v = await view(page);
	return { x: (x - v.box.x - v.tx) / v.zoom, y: (y - v.box.y - v.ty) / v.zoom };
}

// Scrolls the board until the board point (x, y) is at the centre of the view.
async function panTo(page: Page, x: number, y: number) {
	for (let attempt = 0; attempt < 12; attempt++) {
		const v = await view(page);
		const centre = await toBoard(
			page,
			v.box.x + v.box.width / 2,
			v.box.y + v.box.height / 2,
		);
		const dx = (x - centre.x) * v.zoom;
		const dy = (y - centre.y) * v.zoom;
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

async function resetZoom(page: Page) {
	await page.getByRole("button", { name: "Reset zoom to 100%" }).click();
	await page.waitForTimeout(300);
}

// Drops files on the board at a board point, the way a drag from the desktop does.
async function dropFiles(
	page: Page,
	files: { name: string; mimeType: string; buffer: Buffer }[],
	at: { x: number; y: number },
) {
	await panTo(page, at.x + 120, at.y + 100);
	const point = await toScreen(page, at.x, at.y);
	const payload = files.map((file) => ({
		name: file.name,
		mimeType: file.mimeType,
		base64: file.buffer.toString("base64"),
	}));
	const dataTransfer = await page.evaluateHandle((items) => {
		const data = new DataTransfer();
		for (const item of items) {
			const bytes = Uint8Array.from(atob(item.base64), (c) => c.charCodeAt(0));
			data.items.add(new File([bytes], item.name, { type: item.mimeType }));
		}
		return data;
	}, payload);
	const pane = board(page).locator(".react-flow__pane");
	const event = { dataTransfer, clientX: point.x, clientY: point.y };
	await pane.dispatchEvent("dragover", event);
	await pane.dispatchEvent("drop", event);
}

// Clicks a spot with nothing on it, which ends editing and clears the selection.
async function clickAway(page: Page) {
	const { box } = await view(page);
	const spot = await page.evaluate((box) => {
		for (let y = box.y + 16; y < box.y + box.height - 80; y += 24)
			for (let x = box.x + 16; x < box.x + box.width - 16; x += 24) {
				const hit = document.elementFromPoint(x, y);
				if (hit?.classList.contains("react-flow__pane")) return { x, y };
			}
		return null;
	}, box);
	if (!spot) throw new Error("no empty spot on the board");
	await page.mouse.click(spot.x, spot.y);
}

// The note holding `text`. Notes are found by their text because the order of nodes in the page
// changes as items are added.
async function noteWithText(page: Page, text: string) {
	const notes = page.locator(".react-flow__node-text");
	const index = await notes.evaluateAll(
		(nodes, text) =>
			nodes.findIndex((node) => node.querySelector("textarea")?.value === text),
		text,
	);
	if (index < 0) throw new Error(`note not found: ${text}`);
	return notes.nth(index);
}

async function addNote(
	page: Page,
	at: { x: number; y: number },
	text: string,
	tag?: string,
	width?: number,
) {
	await panTo(page, at.x + 120, at.y + 60);
	const point = await toScreen(page, at.x, at.y);
	await page.mouse.dblclick(point.x, point.y);
	await page.keyboard.type(text);
	await clickAway(page);
	const note = await noteWithText(page, text);
	if (width) await resizeWidth(page, note, width);
	if (tag && tag !== "Ink") {
		await note.click({ position: { x: 20, y: 6 } });
		await page
			.getByRole("group", { name: "Colour" })
			.getByRole("button", { name: tag, exact: true })
			.click();
		await clickAway(page);
	}
	await saved(page);
	return note;
}

async function resizeWidth(page: Page, node: Locator, width: number) {
	await node.click({ position: { x: 20, y: 6 } });
	const corner = node.locator(".react-flow__resize-control.bottom.right");
	const box = await corner.boundingBox();
	const nodeBox = await node.boundingBox();
	if (!box || !nodeBox) throw new Error("resize handle not on screen");
	const { zoom } = await view(page);
	const x = box.x + box.width / 2;
	const y = box.y + box.height / 2;
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + (width * zoom - nodeBox.width), y, { steps: 6 });
	await page.mouse.up();
	await clickAway(page);
}

async function centreOf(locator: Locator) {
	const box = await locator.boundingBox();
	if (!box) throw new Error("not on screen");
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function drawArrow(
	page: Page,
	from: { x: number; y: number },
	to: { x: number; y: number },
) {
	await page.keyboard.press("a");
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(to.x, to.y, { steps: 10 });
	await page.mouse.up();
	await page.keyboard.press("Escape");
	await saved(page);
}

// Makes a character frame whose top-left corner is at the board point `at`, with a note and a
// picture inside it.
async function addCharacter(
	page: Page,
	name: string,
	at: { x: number; y: number },
	note: string,
	picture: Buffer,
) {
	// A new frame is centred in the view (480 by 360), so centre the view where it should go.
	await resetZoom(page);
	await panTo(page, at.x + 240, at.y + 180);
	await page.keyboard.press("c");
	await page.getByRole("dialog").getByLabel("Name").fill(name);
	await page.getByRole("button", { name: "Create" }).click();
	const frame = page.getByTestId("character-frame").filter({ hasText: name });
	await frame.waitFor();
	// Let the zoom to the new frame finish, then go back to 100% for placing things.
	await page.waitForTimeout(500);
	await clickAway(page);
	await resetZoom(page);
	const noteItem = await addNote(page, { x: at.x + 24, y: at.y + 56 }, note);
	await resizeWidth(page, noteItem, 236);
	await dropFiles(
		page,
		[
			{
				name: `${name.toLowerCase()}.png`,
				mimeType: "image/png",
				buffer: picture,
			},
		],
		{ x: at.x + 282, y: at.y + 56 },
	);
	await page
		.getByRole("button", { name: `View ${name.toLowerCase()}.png full size` })
		.waitFor();
	await saved(page);
}

async function setTheme(context: BrowserContext, theme: "light" | "dark") {
	await context.addInitScript((value) => {
		localStorage.setItem("scene:theme", value);
	}, theme);
}

async function shoot(
	page: Page,
	name: string,
	height: number = VIEWPORT.height,
) {
	// Nothing mid-transition, no pointer resting on a control.
	await page.mouse.move(VIEWPORT.width - 2, VIEWPORT.height / 2);
	await page.waitForTimeout(700);
	const path = join(assets, `${name}.png`);
	await page.screenshot({
		path,
		animations: "disabled",
		caret: "initial",
		clip: { x: 0, y: 0, width: VIEWPORT.width, height },
	});
	console.log(`${name}.png  ${Math.round(statSync(path).size / 1024)} KB`);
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

	// The Desk: two characters, index cards, a picture, a sound, a link, and arrows.
	const { boards } = await send(
		context,
		"GET",
		`/api/projects/${projectId}/boards`,
	);
	const desk = boards[0];
	await send(context, "PATCH", `/api/boards/${desk.id}`, { name: "Low Tide" });
	await send(context, "POST", `/api/projects/${projectId}/boards`, {
		name: "Locations",
	});
	await page.goto(`/p/${projectId}/desk/${desk.id}`);
	await board(page).waitFor();
	await saved(page);

	// Three frames along the top; index cards, a picture, a sound, and a link below them.
	const people: [string, string, Parameters<typeof drawPng>[1]][] = [
		[
			"Nell",
			"Left at nineteen and built a life inland. Still climbs the stairs two at a time.",
			"portrait-nell",
		],
		[
			"August",
			"Keeper for forty years. Talks to the lamp, never about the letter.",
			"portrait-august",
		],
		[
			"Tomas",
			"Surveyor. Grew up under an automatic light and has never forgiven it.",
			"portrait-tomas",
		],
	];
	for (const [index, [name, note, picture]] of people.entries())
		await addCharacter(
			page,
			name,
			{ x: index * 520, y: 0 },
			note,
			await drawPng(page, picture),
		);

	const cards: [number, number, string, string][] = [
		[
			0,
			420,
			"Blue",
			"Act two turns when the causeway floods and Tomas cannot leave.",
		],
		[260, 420, "Pink", 'August never says "automated". He says "the letter".'],
		[
			0,
			530,
			"Green",
			"Ending: Nell keeps the key. The light goes out in March either way.",
		],
		[
			260,
			530,
			"Ink",
			"Open on the lamp going dark. We do not see the sea until Nell does.",
		],
	];
	for (const [x, y, tag, text] of cards)
		await addNote(page, { x, y }, text, tag, 240);

	await dropFiles(
		page,
		[
			{
				name: "brannock-point.png",
				mimeType: "image/png",
				buffer: await drawPng(page, "seascape"),
			},
		],
		{ x: 580, y: 420 },
	);
	await page
		.getByRole("button", { name: "View brannock-point.png full size" })
		.waitFor();
	await dropFiles(
		page,
		[{ name: "foghorn.wav", mimeType: "audio/wav", buffer: foghornWav() }],
		{ x: 940, y: 420 },
	);
	await page.locator("audio").waitFor({ state: "attached" });
	await saved(page);

	// A link, pasted with the pointer where it should land.
	await panTo(page, 1300, 480);
	const linkAt = await toScreen(page, 1220, 420);
	await page.mouse.move(linkAt.x, linkAt.y);
	await page.evaluate(() => {
		const data = new DataTransfer();
		data.setData("text/plain", "https://en.wikipedia.org/wiki/Foghorn");
		document.dispatchEvent(
			new ClipboardEvent("paste", { clipboardData: data, bubbles: true }),
		);
	});
	const title = page.getByLabel("Link title");
	await title.fill("Foghorns: how far the sound carries");
	await title.press("Enter");
	await clickAway(page);
	await saved(page);

	// Arrows: from the note about August to his frame, and from the opening note to the picture.
	const picture = page.locator(".react-flow__node", {
		has: page.getByRole("button", {
			name: "View brannock-point.png full size",
		}),
	});
	await panTo(page, 560, 380);
	const [, aboutAugust, , opening] = cards.map((card) => card[3]);
	if (!aboutAugust || !opening) throw new Error("notes missing");
	await drawArrow(
		page,
		await centreOf(await noteWithText(page, aboutAugust)),
		await toScreen(page, 700, 250),
	);
	await drawArrow(
		page,
		await centreOf(await noteWithText(page, opening)),
		await centreOf(picture),
	);
	await clickAway(page);
	await saved(page);

	// The second board, with a few cards of its own.
	const { boards: all } = await send(
		context,
		"GET",
		`/api/projects/${projectId}/boards`,
	);
	const locations = all.find((b: { name: string }) => b.name === "Locations");
	await page.goto(`/p/${projectId}/desk/${locations.id}`);
	await board(page).waitFor();
	await saved(page);
	await addNote(
		page,
		{ x: 120, y: 120 },
		"The lamp room: brass, glass, paraffin. Too small for three people.",
		"Goldenrod",
		240,
	);
	await addNote(
		page,
		{ x: 400, y: 120 },
		"The causeway: passable for about four hours either side of low water.",
		"Blue",
		240,
	);
	await dropFiles(
		page,
		[
			{
				name: "causeway.png",
				mimeType: "image/png",
				buffer: await drawPng(page, "causeway"),
			},
		],
		{ x: 120, y: 280 },
	);
	await page
		.getByRole("button", { name: "View causeway.png full size" })
		.waitFor();
	await saved(page);

	await context.close();
	return projectId;
}

async function takeScreenshots(browser: Browser, projectId: string) {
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
			await shoot(page, "projects-light", 520);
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
			await page
				.getByRole("complementary", { name: "Margin" })
				.getByRole("region", { name: "TOMAS" })
				.getByRole("img")
				.waitFor();
		}
		await page.waitForTimeout(500);
		// Put the scene heading a little below the top of the view.
		await heading.evaluate((el) => {
			const canvas = el.closest(".page-canvas");
			if (!canvas) throw new Error("no page canvas");
			const offset =
				el.getBoundingClientRect().top - canvas.getBoundingClientRect().top;
			canvas.scrollTop += offset - 120;
		});
		await shoot(page, `script-${theme}`);

		if (theme === "light") {
			await page.keyboard.press("ControlOrMeta+Shift+F");
			await page.waitForTimeout(400);
			await shoot(page, "focus-light");
			await page.keyboard.press("Escape");
		}

		await page.goto(`/p/${projectId}/desk`);
		await board(page).waitFor();
		await saved(page);
		await resetZoom(page);
		for (let i = 0; i < 2; i++) {
			await page.getByRole("button", { name: "Zoom out" }).click();
			await page.waitForTimeout(300);
		}
		await panTo(page, 790, 350);
		await shoot(page, `desk-${theme}`);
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
	const projectId = await buildProject(browser);
	await takeScreenshots(browser, projectId);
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
