import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import {
	createProject,
	openScript,
	saveStatus,
	scriptEditor,
	scriptLines,
	signUp,
} from "./helpers";

async function importScript(page: Page, text: string) {
	await page.getByRole("button", { name: "Export", exact: true }).click();
	const choosing = page.waitForEvent("filechooser");
	await page.getByRole("menuitem", { name: "Import Fountain…" }).click();
	await (await choosing).setFiles({
		name: "script.fountain",
		mimeType: "text/plain",
		buffer: Buffer.from(text),
	});
	await page.getByRole("button", { name: "Replace script" }).click();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await expect(saveStatus(page)).toHaveText("Saved");
}

// Seventy one-line actions: 28 to a page, so three pages.
const THREE_PAGES = Array.from(
	{ length: 70 },
	() => "The rain keeps falling on the roof.",
).join("\n\n");

const SCENES = [
	"INT. KITCHEN - NIGHT",
	"",
	"Rain hammers the window. A kettle starts to whistle.",
	"",
	"ARJUN",
	"You left the gas on again.",
	"",
	"EXT. ROOF - DAY",
	"",
	"Wind.",
].join("\n");

async function sheetLayout(page: Page) {
	return page.evaluate(() => {
		const box = (selector: string) =>
			document.querySelector(selector)?.getBoundingClientRect() ?? null;
		const canvas = document.querySelector(".page-canvas") as HTMLElement;
		const margin = document.querySelector('aside[aria-label="Margin"]');
		return {
			sheet: box(".script-page"),
			canvas: box(".page-canvas"),
			scenes: box('aside[aria-label="Scenes"]'),
			margin: margin?.getBoundingClientRect() ?? null,
			drawer: margin?.getAttribute("data-drawer") === "true",
			pageScrolls:
				document.documentElement.scrollWidth >
				document.documentElement.clientWidth,
			canvasScrolls: canvas.scrollWidth > canvas.clientWidth,
		};
	});
}

test("the sheet is never clipped with the margin open, at six window sizes", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Sizes");
	const projectId = await createProject(writer, "Sizes");
	const { page } = writer;
	await openScript(page, projectId);
	await importScript(page, SCENES);
	await page.getByRole("button", { name: "Margin" }).click();
	await expect(
		page.getByRole("complementary", { name: "Margin" }),
	).toBeVisible();

	for (const [width, height] of [
		[1024, 640],
		[1280, 720],
		[1366, 768],
		[1440, 900],
		[1512, 850],
		[1920, 1080],
	] as const) {
		await page.setViewportSize({ width, height });
		await expect
			.poll(async () => {
				const layout = await sheetLayout(page);
				const { sheet, canvas, scenes, margin } = layout;
				if (!sheet || !canvas || !margin) return "missing";
				// The visible area between the panels.
				const left = scenes ? scenes.right : canvas.left;
				const right = Math.min(canvas.right, margin.left);
				const problems = [];
				if (layout.drawer) problems.push("margin covers the page");
				if (sheet.left < left) problems.push(`left ${sheet.left} < ${left}`);
				if (sheet.right > right)
					problems.push(`right ${sheet.right} > ${right}`);
				if (layout.pageScrolls) problems.push("window scrolls sideways");
				if (layout.canvasScrolls) problems.push("canvas scrolls sideways");
				return problems.join(", ") || "ok";
			}, `${width}x${height}`)
			.toBe("ok");
	}
});

test("page numbers show on a three-page script and are not exported", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Pages");
	const projectId = await createProject(writer, "Three pages");
	const { page } = writer;
	await openScript(page, projectId);
	await importScript(page, THREE_PAGES);

	const editor = scriptEditor(page);
	await expect(editor.locator(".page-break")).toHaveText(["2.", "3."]);
	await expect(page.getByText("About 3 pages")).toBeVisible();
	// The breaks sit between lines; they are not lines themselves.
	const lines = await scriptLines(page);
	expect(lines).toHaveLength(70);
	expect(new Set(lines)).toEqual(
		new Set(["action:The rain keeps falling on the roof."]),
	);

	await page.getByRole("button", { name: "Export", exact: true }).click();
	const downloading = page.waitForEvent("download");
	await page.getByRole("menuitem", { name: "Export Fountain" }).click();
	const fountain = await readFile(
		(await (await downloading).path()) as string,
		"utf8",
	);
	expect(fountain).toContain("The rain keeps falling on the roof.");
	expect(fountain).not.toMatch(/^\s*[23]\.\s*$/m);
});

test("focus mode hides the bar and panels, and Escape brings back what was open", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Focus");
	const projectId = await createProject(writer, "Quiet");
	const { page } = writer;
	await page.setViewportSize({ width: 1440, height: 900 });
	await openScript(page, projectId);
	await importScript(page, SCENES);
	await page.getByRole("button", { name: "Margin" }).click();

	const chrome = [
		page.getByRole("banner"),
		page.getByRole("toolbar", { name: "Script tools" }),
		page.getByRole("complementary", { name: "Scenes" }),
		page.getByRole("complementary", { name: "Margin" }),
		saveStatus(page),
	];
	for (const part of chrome) await expect(part).toBeVisible();

	await page.getByRole("button", { name: "Focus mode" }).click();
	for (const part of chrome) await expect(part).toBeHidden();
	await expect(scriptEditor(page)).toBeVisible();
	await expect(page.getByText("Focus mode on. Press Escape")).toBeAttached();

	// Typing keeps the line being written near the middle of the window.
	await scriptEditor(page).locator('p[data-element="action"]').last().click();
	await page.keyboard.press("End");
	for (let i = 0; i < 12; i++) {
		await page.keyboard.press("Enter");
		await page.keyboard.type("Another line of action.");
	}
	await expect
		.poll(() =>
			page.evaluate(() => {
				const caret = getSelection()?.getRangeAt(0).getBoundingClientRect();
				return caret ? Math.abs(caret.top - innerHeight / 2) : 999;
			}),
		)
		.toBeLessThan(60);

	await page.keyboard.press("Escape");
	for (const part of chrome) await expect(part).toBeVisible();

	// The shortcut works too.
	await page.keyboard.press("ControlOrMeta+Shift+F");
	await expect(page.getByRole("banner")).toBeHidden();
	await page.keyboard.press("Escape");
	await expect(page.getByRole("banner")).toBeVisible();
});

test("at 125% the caret lands where the text goes and completion sits under it", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Zoom");
	const projectId = await createProject(writer, "Zoomed");
	const { page } = writer;
	await page.setViewportSize({ width: 1440, height: 900 });
	await openScript(page, projectId);
	await importScript(page, SCENES);

	await page.getByRole("radio", { name: "125%" }).check();
	const editor = scriptEditor(page);
	await expect
		.poll(() => editor.evaluate((node) => node.getBoundingClientRect().width))
		.toBeCloseTo(816 * 1.25, 0);

	// Click at the end of the dialogue line and type: the text joins that line.
	const dialogue = editor.locator('p[data-element="dialogue"]');
	const box = await dialogue.boundingBox();
	if (!box) throw new Error("no dialogue");
	await page.mouse.click(box.x + box.width - 2, box.y + box.height / 2);
	await page.keyboard.type(" Twice.");
	expect(await scriptLines(page)).toContain(
		"dialogue:You left the gas on again. Twice.",
	);

	// Click on the heading's first word and type there.
	const heading = editor.locator('p[data-element="scene_heading"]').first();
	const headingBox = await heading.boundingBox();
	if (!headingBox) throw new Error("no heading");
	await page.mouse.click(
		headingBox.x + 1,
		headingBox.y + headingBox.height / 2,
	);
	await page.keyboard.press("Home");
	await page.keyboard.type("X");
	expect((await scriptLines(page))[0]).toBe(
		"scene_heading:XINT. KITCHEN - NIGHT",
	);

	// A new cue offers ARJUN just under the line being typed.
	await editor.locator('p[data-element="action"]').last().click();
	await page.keyboard.press("End");
	await page.keyboard.press("Enter");
	await page.keyboard.press("Tab");
	await page.keyboard.type("AR");
	const popup = page.getByRole("listbox", { name: "Characters" });
	await expect(popup.getByRole("option", { name: "ARJUN" })).toBeVisible();
	const cue = await editor
		.locator('p[data-element="character"]')
		.last()
		.boundingBox();
	const popupBox = await popup.boundingBox();
	if (!cue || !popupBox) throw new Error("no popup");
	expect(popupBox.y).toBeGreaterThanOrEqual(cue.y + cue.height - 2);
	expect(popupBox.y).toBeLessThan(cue.y + cue.height + 24);
	expect(Math.abs(popupBox.x - cue.x)).toBeLessThan(40);
});

test("the scene list shows a typed scene's tag, location, time, and length", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Scenes");
	const projectId = await createProject(writer, "One scene");
	const { page } = writer;
	await openScript(page, projectId);
	await scriptEditor(page).click();
	await expect(scriptEditor(page).locator("p[data-hint]")).toHaveCount(1);
	await page.keyboard.type("int. kitchen - night");
	await expect(scriptEditor(page).locator("p[data-hint]")).toHaveCount(0);
	await page.keyboard.press("Enter");
	await page.keyboard.type("Rain hammers the window.");

	const scene = page
		.getByRole("complementary", { name: "Scenes" })
		.getByRole("button", { name: /int\. kitchen - night/i });
	await expect(scene).toHaveAttribute("aria-current", "location");
	await expect(scene.getByText("INT", { exact: true })).toBeVisible();
	await expect(scene.getByText("KITCHEN", { exact: true })).toBeVisible();
	await expect(scene.getByText("NIGHT", { exact: true })).toBeVisible();
	await expect(scene.getByText("1/8", { exact: true })).toBeVisible();
});

test("the sheet is dark paper in the dark theme unless white page is chosen", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Paper");
	const projectId = await createProject(writer, "Paper");
	const { page } = writer;
	await page.addInitScript(() => localStorage.setItem("scene:theme", "dark"));
	await openScript(page, projectId);
	const colours = () =>
		scriptEditor(page).evaluate((node) => {
			const style = getComputedStyle(node);
			return [style.backgroundColor, style.color];
		});
	await expect.poll(colours).toEqual(["rgb(30, 30, 33)", "rgb(232, 232, 228)"]);
	await page.getByRole("button", { name: "White page" }).click();
	await expect.poll(colours).toEqual(["rgb(255, 255, 255)", "rgb(23, 23, 26)"]);
	await page.reload();
	await expect.poll(colours).toEqual(["rgb(255, 255, 255)", "rgb(23, 23, 26)"]);

	// The same with the theme left to a dark system setting, in the built CSS.
	await page.emulateMedia({ colorScheme: "dark" });
	await page.evaluate(() => localStorage.removeItem("scene:theme"));
	await page.addInitScript(() => localStorage.removeItem("scene:theme"));
	await page.reload();
	await expect(page.locator("html")).not.toHaveAttribute("data-theme", /./);
	await expect.poll(colours).toEqual(["rgb(255, 255, 255)", "rgb(23, 23, 26)"]);
	await page.getByRole("button", { name: "White page" }).click();
	await expect.poll(colours).toEqual(["rgb(30, 30, 33)", "rgb(232, 232, 228)"]);
});

test("after a reload in the dark theme, only one scene is ever marked", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Marks");
	const projectId = await createProject(writer, "Marks");
	const { page } = writer;
	await page.addInitScript(() => {
		localStorage.setItem("scene:theme", "dark");
		// Every frame, how many scene rows have a background painted on them.
		const counts: number[] = [];
		(window as unknown as { marked: number[] }).marked = counts;
		const tick = () => {
			const rows = document.querySelectorAll(
				'aside[aria-label="Scenes"] li > button',
			);
			if (rows.length > 1)
				counts.push(
					[...rows].filter(
						(row) =>
							getComputedStyle(row).backgroundColor !== "rgba(0, 0, 0, 0)",
					).length,
				);
			requestAnimationFrame(tick);
		};
		requestAnimationFrame(tick);
	});
	await openScript(page, projectId);
	await importScript(
		page,
		"INT. KITCHEN - NIGHT\n\nRain.\n\nEXT. ROOF - DAY\n\nWind.",
	);
	await page.mouse.move(700, 400);
	await page.reload();
	await expect(saveStatus(page)).toHaveText("Saved");
	await page.waitForTimeout(800);
	const counts = await page.evaluate(
		() => (window as unknown as { marked: number[] }).marked,
	);
	expect(counts.length).toBeGreaterThan(10);
	expect(Math.max(...counts)).toBe(1);
	await expect(
		page
			.getByRole("complementary", { name: "Scenes" })
			.locator('button[aria-current="location"]'),
	).toHaveCount(1);
});
