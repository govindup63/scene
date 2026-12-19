import { expect, type Page, test } from "@playwright/test";
import { boards, createProject, signUp } from "./helpers";

function board(page: Page) {
	return page.getByRole("application", { name: "Board" });
}

function tools(page: Page) {
	return page.getByRole("toolbar", { name: "Board tools" });
}

async function openNewBoard(page: Page, person: Parameters<typeof boards>[0]) {
	const projectId = await createProject(person, "Design");
	const [desk] = await boards(person, projectId);
	if (!desk) throw new Error("no board");
	await page.goto(`/p/${projectId}/desk/${desk.id}`);
	await expect(board(page)).toBeVisible();
	await expect(page.getByText("Saved")).toBeVisible();
}

async function addNote(page: Page, x: number, y: number, text: string) {
	await board(page).dblclick({ position: { x, y } });
	await page.keyboard.type(text);
	await board(page).click({ position: { x: 900, y: 450 } });
}

test("each tool letter picks its tool, and the same letters typed in a note are text", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Letters");
	const { page } = writer;
	await openNewBoard(page, writer);

	for (const [key, name] of [
		["t", "Text"],
		["d", "Draw"],
		["a", "Arrow"],
		["v", "Select"],
	] as const) {
		await page.keyboard.press(key);
		await expect(tools(page).getByRole("button", { name })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
	}

	// C opens the new character dialog, and the letter does not land in its name field.
	await page.keyboard.press("c");
	const dialog = page.getByRole("dialog", { name: "New character" });
	await expect(dialog).toBeVisible();
	await expect(dialog.getByLabel("Name")).toHaveValue("");
	await page.keyboard.type("vtda");
	await expect(dialog.getByLabel("Name")).toHaveValue("vtda");
	await page.keyboard.press("Escape");
	await expect(dialog).toHaveCount(0);

	// U opens the file picker.
	const choosing = page.waitForEvent("filechooser");
	await page.keyboard.press("u");
	await choosing;

	await board(page).dblclick({ position: { x: 300, y: 200 } });
	await page.keyboard.type("vtdacu");
	await expect(page.getByLabel("Note")).toHaveValue("vtdacu");
	await expect(
		tools(page).getByRole("button", { name: "Select" }),
	).toHaveAttribute("aria-pressed", "true");
	await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a note's tag colour can be changed and survives a reload", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Tagger");
	const { page } = writer;
	await openNewBoard(page, writer);
	await addNote(page, 300, 200, "She hides the letter.");

	const note = page.locator(".react-flow__node-text");
	const tag = note.locator("[data-tag]");
	await expect(tag).toHaveAttribute("data-tag", "Ink");
	await expect(page.getByRole("group", { name: "Colour" })).toHaveCount(0);

	await note.click();
	const colours = page.getByRole("group", { name: "Colour" });
	await expect(
		colours.getByRole("button", { name: "Ink", exact: true }),
	).toHaveAttribute("aria-pressed", "true");
	await colours.getByRole("button", { name: "Green" }).click();
	await expect(tag).toHaveAttribute("data-tag", "Green");
	await expect(page.getByText("Saved")).toBeVisible();

	await page.reload();
	await expect(tag).toHaveAttribute("data-tag", "Green");
	const green = await tag.evaluate(
		(el) => getComputedStyle(el).backgroundColor,
	);
	expect(green).toBe("rgb(44, 133, 81)");
});

test("an Ink drawing is light on the dark board, while drawn and once finished", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Inker");
	const { page } = writer;
	await openNewBoard(page, writer);
	await page
		.getByRole("radiogroup", { name: "Theme" })
		.first()
		.getByRole("radio", { name: "Dark" })
		.check();
	const canvas = await page
		.locator(".react-flow__background")
		.evaluate((el) => getComputedStyle(el).backgroundColor);

	// The theme switch keeps focus, and letters typed into a field are not shortcuts.
	await board(page).click({ position: { x: 900, y: 450 } });
	await page.keyboard.press("d");
	const box = await board(page).boundingBox();
	if (!box) throw new Error("not on screen");
	await page.mouse.move(box.x + 200, box.y + 200);
	await page.mouse.down();
	for (let i = 1; i <= 10; i++)
		await page.mouse.move(box.x + 200 + i * 15, box.y + 200 + i * 6);
	const drawing = page
		.getByTestId("drawing-layer")
		.locator("path")
		.evaluate((el) => getComputedStyle(el).fill);
	expect(await drawing).toBe("rgb(232, 232, 228)");
	await page.mouse.up();

	const stroke = page
		.getByRole("img", { name: "Drawing" })
		.locator("path")
		.evaluate((el) => getComputedStyle(el).fill);
	const fill = await stroke;
	expect(fill).not.toBe(canvas);
	expect(fill).toBe("rgb(232, 232, 228)");
});

test("the zoom percentage goes back to 100% when clicked", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Zoomer");
	const { page } = writer;
	await openNewBoard(page, writer);
	const level = page.getByRole("button", { name: "Reset zoom to 100%" });
	await expect(level).toHaveText("100%");
	await page.getByRole("button", { name: "Zoom out" }).click();
	await expect(level).not.toHaveText("100%");
	await level.click();
	await expect(level).toHaveText("100%");
});

test("an empty board says how to start, until the first note is on it", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Starter");
	const { page } = writer;
	await openNewBoard(page, writer);
	const hint = page.getByText(/Double-click to write a note/);
	await expect(hint).toBeVisible();
	// The line does not stand in the way of the double-click it describes.
	await addNote(page, 640, 320, "First thing");
	await expect(page.getByLabel("Note")).toHaveValue("First thing");
	await expect(hint).toHaveCount(0);
});

for (const size of [
	{ width: 1280, height: 720 },
	{ width: 1440, height: 900 },
]) {
	test(`at ${size.width}x${size.height} the tools and the zoom float inside the board apart`, async ({
		browser,
	}) => {
		const writer = await signUp(browser, "Sizer");
		const { page } = writer;
		await page.setViewportSize(size);
		await openNewBoard(page, writer);
		// Colours showing make the tool cluster as large as it gets.
		await page.keyboard.press("d");
		await expect(page.getByRole("group", { name: "Colour" })).toBeVisible();
		const area = await board(page).boundingBox();
		const bar = await tools(page).boundingBox();
		const colours = await page
			.getByRole("group", { name: "Colour" })
			.boundingBox();
		const zoom = await page.getByRole("group", { name: "Zoom" }).boundingBox();
		if (!area || !bar || !colours || !zoom) throw new Error("not on screen");
		for (const b of [bar, colours, zoom]) {
			expect(b.x).toBeGreaterThanOrEqual(area.x);
			expect(b.y).toBeGreaterThanOrEqual(area.y);
			expect(b.x + b.width).toBeLessThanOrEqual(area.x + area.width);
			expect(b.y + b.height).toBeLessThanOrEqual(area.y + area.height);
		}
		// They float: 16 px clear of the board's bottom edge, and the zoom of its right edge.
		expect(area.y + area.height - (bar.y + bar.height)).toBe(16);
		expect(area.y + area.height - (zoom.y + zoom.height)).toBe(16);
		expect(area.x + area.width - (zoom.x + zoom.width)).toBe(16);
		for (const b of [bar, colours])
			expect(
				b.x + b.width <= zoom.x ||
					zoom.x + zoom.width <= b.x ||
					b.y + b.height <= zoom.y ||
					zoom.y + zoom.height <= b.y,
			).toBe(true);
	});
}
