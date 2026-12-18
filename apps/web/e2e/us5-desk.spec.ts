import { expect, type Locator, type Page, test } from "@playwright/test";
import { attachmentFile, dropFiles, pngFile, wavFile } from "./files";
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
	await page.getByRole("button", { name: "Document" }).click();
	const list = page.getByRole("list", { name: "Board items" });
	await expect(list.getByRole("listitem")).toHaveCount(6);
	const docNote = list.getByLabel("Note");
	await docNote.fill("He always closes the door.");
	await page.getByRole("button", { name: "Free" }).click();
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
