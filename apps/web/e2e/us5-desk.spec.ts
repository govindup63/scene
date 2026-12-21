import { expect, type Locator, type Page, test } from "@playwright/test";
import {
	attachmentFile,
	dropFiles,
	pngFile,
	type TestFile,
	wavFile,
} from "./files";
import { boards, createProject, send, signInAdmin, signUp } from "./helpers";

function board(page: Page) {
	return page.getByRole("application", { name: "Board" });
}

function boardStatus(page: Page) {
	return page.locator("section").getByRole("status").first();
}

async function centre(locator: Locator) {
	const box = await locator.boundingBox();
	if (!box) throw new Error("not on screen");
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

// The board's zoom level, from the viewport's transform matrix.
async function zoom(page: Page): Promise<number> {
	const transform = await page
		.locator(".react-flow__viewport")
		.evaluate((el) => getComputedStyle(el).transform);
	return Number(transform.match(/-?[\d.]+/g)?.[0] ?? 1);
}

async function openDesk(page: Page, projectId: string, boardId: string) {
	await page.goto(`/p/${projectId}/desk/${boardId}`);
	await expect(board(page)).toBeVisible();
	await expect(page.getByText("Saved")).toBeVisible();
}

// Quickstart scenario 5 and User Story 5.
test("a writer types, drops, draws, pastes, rearranges, edits in document view, and it all survives a reload", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Desk");
	const projectId = await createProject(writer, "References");
	const [desk] = await boards(writer, projectId);
	if (!desk) throw new Error("no board");
	const { page } = writer;
	await openDesk(page, projectId, desk.id);
	const surface = board(page);

	// Click an empty spot with the text tool and type: the note sits there.
	await page.getByRole("button", { name: "Text" }).click();
	await surface.click({ position: { x: 140, y: 100 } });
	await page.keyboard.type("He never closes the door.");
	await surface.click({ position: { x: 1000, y: 300 } });
	const note = page.getByLabel("Note");
	await expect(note).toHaveValue("He never closes the door.");
	const surfaceBox = await surface.boundingBox();
	const noteBox = await note.boundingBox();
	if (!surfaceBox || !noteBox) throw new Error("not on screen");
	expect(noteBox.x - surfaceBox.x).toBeGreaterThan(120);
	expect(noteBox.x - surfaceBox.x).toBeLessThan(180);

	// Drop an image, an audio file, and a file Scene cannot preview.
	await dropFiles(page, surface, [pngFile("face.png")], { x: 350, y: 60 });
	const image = page.getByRole("button", { name: "View face.png full size" });
	await expect(image).toBeVisible();
	await dropFiles(page, surface, [wavFile("memo.wav")], { x: 650, y: 60 });
	const audio = page.locator("audio");
	await expect(audio).toHaveCount(1);
	await expect
		.poll(() => audio.evaluate((el: HTMLAudioElement) => el.readyState))
		.toBeGreaterThanOrEqual(1);
	expect(
		await audio.evaluate((el: HTMLAudioElement) => el.duration),
	).toBeCloseTo(0.5, 1);
	await dropFiles(page, surface, [attachmentFile("treatment.xyz")], {
		x: 650,
		y: 240,
	});
	await expect(surface.getByText("treatment.xyz")).toBeVisible();
	const downloading = page.waitForEvent("download");
	await surface.getByRole("link", { name: "Download" }).click();
	const download = await downloading;
	expect(download.suggestedFilename()).toBe("treatment.xyz");

	// The image opens full size: the first click selects it, the next opens it.
	await image.click();
	await page.waitForTimeout(300);
	await image.click();
	await expect(page.getByRole("dialog").getByRole("img")).toBeVisible();
	await page.keyboard.press("Escape");

	// Draw a stroke.
	await page.getByRole("button", { name: "Draw" }).click();
	await page.mouse.move(surfaceBox.x + 120, surfaceBox.y + 300);
	await page.mouse.down();
	for (let i = 1; i <= 10; i++)
		await page.mouse.move(
			surfaceBox.x + 120 + i * 12,
			surfaceBox.y + 300 + i * 5,
		);
	await page.mouse.up();
	await page.keyboard.press("Escape");
	await expect(surface.getByRole("img", { name: "Drawing" })).toHaveCount(1);

	// Paste a web address: a link card with the address and a title.
	await page.mouse.move(surfaceBox.x + 350, surfaceBox.y + 360);
	await page.evaluate(() => {
		const data = new DataTransfer();
		data.setData("text/plain", "https://example.org/the-house");
		document.dispatchEvent(
			new ClipboardEvent("paste", { clipboardData: data, bubbles: true }),
		);
	});
	await expect(page.getByLabel("Link title")).toHaveValue("example.org");
	await expect(page.getByText("https://example.org/the-house")).toBeVisible();

	// Move the image.
	const imageNode = page.locator(".react-flow__node", { has: image });
	const before = await imageNode.boundingBox();
	if (!before) throw new Error("not on screen");
	await page.mouse.move(before.x + 20, before.y + 20);
	await page.mouse.down();
	await page.mouse.move(before.x + 120, before.y + 70, { steps: 8 });
	await page.mouse.up();
	const moved = await imageNode.boundingBox();
	expect((moved?.x ?? 0) - before.x).toBeGreaterThan(60);

	// Resize it from its corner handle while it is selected.
	const corner = imageNode.locator(".react-flow__resize-control.bottom.right");
	await expect(corner).toBeVisible();
	const handle = await centre(corner);
	await page.mouse.move(handle.x, handle.y);
	await page.mouse.down();
	await page.mouse.move(handle.x + 80, handle.y + 60, { steps: 6 });
	await page.mouse.up();
	const resized = await imageNode.boundingBox();
	const resizedWidth = (resized?.width ?? 0) / (await zoom(page));
	expect(
		Math.round((resized?.width ?? 0) - (moved?.width ?? 0)),
	).toBeGreaterThan(40);

	// Document view lists the same items; editing the note there changes the board.
	await page.getByRole("radio", { name: "Document" }).click();
	const list = page.getByRole("list", { name: "Board items" });
	await expect(list.getByRole("listitem")).toHaveCount(6);
	const docNote = list.getByLabel("Note");
	await docNote.fill("He always closes the door.");
	await page.getByRole("radio", { name: "Free" }).click();
	await expect(page.getByLabel("Note")).toHaveValue(
		"He always closes the door.",
	);
	await expect(boardStatus(page)).toHaveText("Saved");

	await page.reload();
	await expect(board(page)).toBeVisible();
	await expect(page.getByLabel("Note")).toHaveValue(
		"He always closes the door.",
	);
	await expect(
		page.getByRole("button", { name: "View face.png full size" }),
	).toBeVisible();
	await expect(page.locator("audio")).toHaveCount(1);
	await expect(board(page).getByText("treatment.xyz")).toBeVisible();
	await expect(page.getByRole("img", { name: "Drawing" })).toHaveCount(1);
	await expect(page.getByLabel("Link title")).toHaveValue("example.org");
	// Opening a board fits everything into view with room around it.
	const shown = await board(page).boundingBox();
	if (!shown) throw new Error("not on screen");
	for (const node of await page.locator(".react-flow__node").all()) {
		const box = await node.boundingBox();
		if (!box) continue;
		expect(box.x - shown.x).toBeGreaterThan(30);
		expect(shown.x + shown.width - (box.x + box.width)).toBeGreaterThan(30);
		expect(box.y - shown.y).toBeGreaterThan(30);
		expect(shown.y + shown.height - (box.y + box.height)).toBeGreaterThan(30);
	}
	const afterReload = await page
		.locator(".react-flow__node", {
			has: page.getByRole("button", { name: "View face.png full size" }),
		})
		.boundingBox();
	expect(
		Math.abs((afterReload?.width ?? 0) / (await zoom(page)) - resizedWidth),
	).toBeLessThan(2);
});

test("a project holds several named boards, each with its own contents", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Boards");
	const projectId = await createProject(writer, "Many boards");
	const [desk] = await boards(writer, projectId);
	if (!desk) throw new Error("no board");
	const { page } = writer;
	await openDesk(page, projectId, desk.id);
	const rail = page.getByRole("navigation", { name: "Boards" });

	for (const name of ["Arjun", "Mood", "The house"]) {
		await page.getByRole("button", { name: "New board" }).click();
		await page.getByLabel("Board name").fill(name);
		await page.getByLabel("Board name").press("Enter");
		await expect(rail.getByRole("link", { name })).toBeVisible();
		await rail.getByRole("link", { name }).click();
		await expect(page.getByRole("heading", { name, level: 2 })).toBeVisible();
		await board(page).dblclick({ position: { x: 300, y: 200 } });
		await page.keyboard.type(`Only on ${name}`);
		await board(page).click({ position: { x: 700, y: 500 } });
		await expect(page.getByText("Saved")).toBeVisible();
	}

	await page.reload();
	for (const name of ["Arjun", "Mood", "The house"]) {
		await rail.getByRole("link", { name }).click();
		await expect(page.getByLabel("Note")).toHaveValue(`Only on ${name}`);
	}
	await expect(rail.getByRole("link")).toHaveCount(4);
});

test("the board extends in every direction when panned and zoomed", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Pan");
	const projectId = await createProject(writer, "Far away");
	const [desk] = await boards(writer, projectId);
	if (!desk) throw new Error("no board");
	const { page } = writer;
	await openDesk(page, projectId, desk.id);
	const surface = board(page);
	const box = await surface.boundingBox();
	if (!box) throw new Error("not on screen");
	// Pan a long way up and left with the wheel, then put a note there.
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	for (let i = 0; i < 20; i++) await page.mouse.wheel(-400, -400);
	await surface.dblclick({ position: { x: 300, y: 300 } });
	await page.keyboard.type("Far corner");
	await surface.click({ position: { x: 700, y: 500 } });
	await expect(page.getByText("Saved")).toBeVisible();
	const viewport = await page
		.locator(".react-flow__viewport")
		.evaluate((el) => getComputedStyle(el).transform);
	const [, , , , tx = "0", ty = "0"] = viewport.match(/-?[\d.]+/g) ?? [];
	expect(Number(tx)).toBeGreaterThanOrEqual(2000);
	expect(Number(ty)).toBeGreaterThanOrEqual(2000);
	// The dotted background still fills the view.
	await expect(page.locator(".react-flow__background")).toBeVisible();
	await page.getByRole("button", { name: /zoom out/i }).click();
	await page.getByRole("button", { name: /zoom out/i }).click();
	await expect(page.getByLabel("Note")).toBeVisible();
});

// Spec edge cases: files over the limit, and a server that cannot store files.
test("an upload over the limit or onto a full disk says why and leaves nothing on the board", async ({
	browser,
}) => {
	const admin = await signInAdmin(browser);
	const writer = await signUp(browser, "Uploader");
	const projectId = await createProject(writer, "Big files");
	const [desk] = await boards(writer, projectId);
	if (!desk) throw new Error("no board");
	const { page } = writer;

	await send(admin.context, "PATCH", "/api/admin/settings", {
		maxUploadBytes: 1024 * 1024,
	});
	try {
		await openDesk(page, projectId, desk.id);
		await dropFiles(
			page,
			board(page),
			[attachmentFile("huge.bin", 1536 * 1024)],
			{ x: 300, y: 300 },
		);
		await expect(page.getByRole("alert")).toContainText(
			'"huge.bin" is too large to upload. The limit is 1 MB.',
		);
		await expect(page.locator(".react-flow__node")).toHaveCount(0);
	} finally {
		await send(admin.context, "PATCH", "/api/admin/settings", {
			maxUploadBytes: 50 * 1024 * 1024,
		});
	}

	// The real server cannot be made to run out of disk here, so the upload request is answered
	// with exactly what the server sends when writing the file fails for lack of space.
	await page.route(`**/api/projects/${projectId}/files`, (route) =>
		route.fulfill({
			status: 507,
			contentType: "application/json",
			body: JSON.stringify({
				error: {
					code: "storage_full",
					message:
						"The server is out of disk space, so the file was not saved. Ask the person who runs this Scene to free some space.",
				},
			}),
		}),
	);
	await dropFiles(page, board(page), [pngFile("still.png")], {
		x: 300,
		y: 300,
	});
	await expect(
		page.getByText(
			/Could not upload "still\.png"\. The server is out of disk space/,
		),
	).toBeVisible();
	await expect(page.locator(".react-flow__node")).toHaveCount(0);
});

test("the board shows no library attribution badge", async ({ browser }) => {
	const writer = await signUp(browser, "Badge");
	const projectId = await createProject(writer, "Clean board");
	const [desk] = await boards(writer, projectId);
	if (!desk) throw new Error("no board");
	await openDesk(writer.page, projectId, desk.id);

	await expect(writer.page.locator(".react-flow__attribution")).toHaveCount(0);
});

// User Story 5, scenarios 10 and 11.
test("arrows join two notes and follow them, sit freely on the board, and outlive a deleted note", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Arrows");
	const projectId = await createProject(writer, "Joined up");
	const [desk] = await boards(writer, projectId);
	if (!desk) throw new Error("no board");
	const { page } = writer;
	await openDesk(page, projectId, desk.id);
	const surface = board(page);
	const surfaceBox = await surface.boundingBox();
	if (!surfaceBox) throw new Error("not on screen");

	for (const [x, text] of [
		[200, "She hears the car."],
		[700, "She hides the letter."],
	] as const) {
		await surface.dblclick({ position: { x, y: 200 } });
		await page.keyboard.type(text);
		await surface.click({ position: { x: 1000, y: 300 } });
	}
	const notes = page.locator(".react-flow__node-text");
	await expect(notes).toHaveCount(2);
	const arrows = page.locator(".react-flow__node-arrow");
	// The visible line is the last path in each arrow.
	const line = (index: number) =>
		arrows.nth(index).locator("path").last().boundingBox();

	// Drag from one note to the other with the arrow tool.
	const first = await centre(notes.nth(0));
	const second = await centre(notes.nth(1));
	await page.keyboard.press("a");
	await page.mouse.move(first.x, first.y);
	await page.mouse.down();
	await page.mouse.move(second.x, second.y, { steps: 8 });
	await expect(page.getByTestId("arrow-target")).toHaveCount(2);
	await page.mouse.up();
	await expect(arrows).toHaveCount(1);
	const joined = await line(0);
	const secondBox = await notes.nth(1).boundingBox();
	const firstBox = await notes.nth(0).boundingBox();
	if (!joined || !secondBox || !firstBox) throw new Error("not on screen");
	// Border to border, not centre to centre.
	expect(joined.x).toBeGreaterThan(firstBox.x + firstBox.width - 2);
	expect(joined.x + joined.width).toBeLessThan(secondBox.x + 2);

	// Move the second note down; the arrow's end goes with it.
	await surface.click({ position: { x: 1000, y: 300 } });
	await page.mouse.move(second.x, second.y);
	await page.mouse.down();
	await page.mouse.move(second.x, second.y + 160, { steps: 8 });
	await page.mouse.up();
	await expect
		.poll(async () => (await line(0))?.height ?? 0)
		.toBeGreaterThan(joined.height + 60);

	// A free arrow on empty board, and a click with the tool that draws nothing.
	await page.keyboard.press("a");
	await page.mouse.click(surfaceBox.x + 300, surfaceBox.y + 450);
	await expect(arrows).toHaveCount(1);
	await page.keyboard.press("a");
	await page.mouse.move(surfaceBox.x + 200, surfaceBox.y + 440);
	await page.mouse.down();
	await page.mouse.move(surfaceBox.x + 450, surfaceBox.y + 420, {
		steps: 6,
	});
	await page.mouse.up();
	await expect(arrows).toHaveCount(2);
	await expect(boardStatus(page)).toHaveText("Saved");

	await page.reload();
	await expect(board(page)).toBeVisible();
	await expect(arrows).toHaveCount(2);
	await expect(notes).toHaveCount(2);

	// Delete the moved note: the arrow stays, its end where it was. The board
	// fits its view once its content has loaded, so wait for that to finish.
	let before = await line(0);
	await expect(async () => {
		const previous = before;
		before = await line(0);
		expect(before).toEqual(previous);
	}).toPass({ intervals: [250] });
	await notes.nth(1).click();
	await page.keyboard.press("Delete");
	await expect(notes).toHaveCount(1);
	await expect(arrows).toHaveCount(2);
	const after = await line(0);
	if (!before || !after) throw new Error("not on screen");
	expect(Math.abs(after.height - before.height)).toBeLessThan(3);
	expect(Math.abs(after.width - before.width)).toBeLessThan(3);
	await expect(boardStatus(page)).toHaveText("Saved");
	await page.reload();
	await expect(arrows).toHaveCount(2);
});

// Tone bursts that get louder and softer, as 8 kHz, 16-bit mono WAV.
function burstsFile(name: string, seconds: number): TestFile {
	const rate = 8000;
	const data = Buffer.alloc(rate * seconds * 2);
	for (let i = 0; i < rate * seconds; i++) {
		const t = i / rate;
		const loudness = t % 1 < 0.6 ? 0.2 + 0.7 * Math.abs(Math.sin(t / 3)) : 0;
		data.writeInt16LE(
			Math.round(Math.sin(2 * Math.PI * 330 * t) * loudness * 32767),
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
	return { name, mimeType: "audio/wav", buffer: Buffer.concat([header, data]) };
}

// FR-048.
test("an audio card shows a ring waveform to click, scrub, and step through, plays, and keeps its waveform", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Waveform");
	const projectId = await createProject(writer, "Sound");
	const [desk] = await boards(writer, projectId);
	if (!desk) throw new Error("no board");
	const { page } = writer;
	await openDesk(page, projectId, desk.id);

	await dropFiles(page, board(page), [burstsFile("bursts.wav", 20)], {
		x: 300,
		y: 200,
	});
	const slider = page.getByRole("slider", { name: "Position in bursts.wav" });
	await expect(slider).toHaveAttribute("data-waveform", "ready");
	const audio = page.locator("audio");
	await expect
		.poll(() => audio.evaluate((el: HTMLAudioElement) => el.duration))
		.toBeCloseTo(20, 1);
	const value = async () => Number(await slider.getAttribute("aria-valuenow"));
	const currentTime = () =>
		audio.evaluate((el: HTMLAudioElement) => el.currentTime);

	// The ring runs clockwise from twelve o'clock. Click at six: playback jumps to half way.
	// A new card grows into place, so wait until the ring has its size and has stopped moving.
	let box = await slider.boundingBox();
	await expect(async () => {
		const previous = box;
		box = await slider.boundingBox();
		expect(box?.width).toBeGreaterThan(100);
		expect(box).toEqual(previous);
	}).toPass({ intervals: [250] });
	if (!box) throw new Error("not on screen");
	const ring = box;
	const onRing = (fraction: number) => ({
		x:
			ring.x +
			ring.width / 2 +
			ring.width * 0.4 * Math.sin(fraction * 2 * Math.PI),
		y:
			ring.y +
			ring.height / 2 -
			ring.height * 0.4 * Math.cos(fraction * 2 * Math.PI),
	});
	const card = page.locator(".react-flow__node-audio");
	const cardBefore = await card.boundingBox();
	const half = onRing(0.5);
	await page.mouse.click(half.x, half.y);
	await expect.poll(value).toBeCloseTo(10, 0);
	await expect.poll(currentTime).toBeCloseTo(10, 0);
	await expect(slider).toHaveAttribute("aria-valuetext", "0:10 of 0:20");

	// Drag around it: the time follows the pointer, and the card stays where it is.
	const start = onRing(0.2);
	await page.mouse.move(start.x, start.y);
	await page.mouse.down();
	for (let step = 1; step <= 10; step++) {
		const at = onRing(0.2 + step * 0.05);
		await page.mouse.move(at.x, at.y);
	}
	await expect.poll(value).toBeCloseTo(14, 0);
	await page.mouse.up();
	await expect.poll(currentTime).toBeCloseTo(14, 0);
	expect(await card.boundingBox()).toEqual(cardBefore);

	// The keyboard steps 5 seconds, and Home goes back to the start.
	await expect(slider).toBeFocused();
	await page.keyboard.press("ArrowRight");
	await expect.poll(value).toBeCloseTo(19, 0);
	await page.keyboard.press("Home");
	await expect.poll(value).toBe(0);
	await page.keyboard.press("ArrowRight");
	await expect.poll(currentTime).toBeCloseTo(5, 0);

	await page.getByRole("button", { name: "Play bursts.wav" }).click();
	await expect
		.poll(() => audio.evaluate((el: HTMLAudioElement) => !el.paused))
		.toBe(true);
	await expect.poll(currentTime).toBeGreaterThan(5.2);
	await page.getByRole("button", { name: "Pause bursts.wav" }).click();
	await expect(boardStatus(page)).toHaveText("Saved");

	// The saved waveform shows at once on the next visit: nothing is fetched to decode it.
	const decodeFetches: string[] = [];
	page.on("request", (request) => {
		if (
			request.resourceType() === "fetch" &&
			request.url().includes("/api/files/")
		)
			decodeFetches.push(request.url());
	});
	await page.reload();
	await expect(slider).toHaveAttribute("data-waveform", "ready");
	await expect(slider).toHaveAttribute("aria-busy", "false");
	await page.waitForTimeout(500);
	expect(decodeFetches).toEqual([]);
});
