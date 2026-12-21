import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import {
	createProject,
	openScript,
	saveStatus,
	scriptEditor,
	signUp,
} from "./helpers";

// The controls on the right of the bar, by how a person finds them.
function rightControls(page: Page) {
	const bar = page.getByRole("banner");
	return {
		share: bar.getByRole("button", { name: "Share" }),
		export: bar.getByRole("button", { name: "Export", exact: true }),
		theme: bar.getByRole("radiogroup", { name: "Theme" }),
		account: bar.getByRole("button", { name: /^Account/ }),
	};
}

async function boxes(page: Page) {
	const controls = rightControls(page);
	const result: Record<string, unknown> = {};
	for (const [name, locator] of Object.entries(controls)) {
		await expect(locator).toBeVisible();
		result[name] = await locator.boundingBox();
	}
	return result;
}

for (const size of [
	{ width: 1440, height: 900 },
	{ width: 1280, height: 720 },
]) {
	test(`at ${size.width}x${size.height} the bar is 48 px and its right-hand controls do not move between Script and Desk`, async ({
		browser,
	}) => {
		const person = await signUp(browser, "Frame");
		const { page, context } = person;
		await page.setViewportSize(size);
		const projectId = await createProject(person, "Long Night");
		await openScript(page, projectId);

		const bar = page.getByRole("banner");
		expect((await bar.boundingBox())?.height).toBe(48);
		const onScript = await boxes(page);

		await bar
			.getByRole("navigation", { name: "Project" })
			.getByRole("link", { name: "Desk" })
			.click();
		await expect(page).toHaveURL(/\/desk\//);
		await expect(
			page.getByRole("application", { name: "Board" }),
		).toBeVisible();
		expect((await bar.boundingBox())?.height).toBe(48);
		expect(await boxes(page)).toEqual(onScript);
		await context.close();
	});
}

test("at 1024 wide and below, nothing in the bar overlaps and a panel over the page can always be closed", async ({
	browser,
}) => {
	const person = await signUp(browser, "Narrow");
	const { page } = person;
	const projectId = await createProject(person, "A Long Project Name Here");
	await openScript(page, projectId);
	await scriptEditor(page).click();
	await page.keyboard.type("Meera waits by the window.");
	await expect(saveStatus(page)).toHaveText("Saved");
	const bar = page.getByRole("banner");
	const margin = page.getByRole("complementary", { name: "Margin" });
	for (const [width, height] of [
		[1024, 640],
		[900, 640],
		[768, 600],
		[700, 600],
	] as const) {
		await page.setViewportSize({ width, height });
		const centre = await bar
			.getByRole("navigation", { name: "Project" })
			.boundingBox();
		const share = await bar
			.getByRole("button", { name: "Share" })
			.boundingBox();
		if (!centre || !share) throw new Error("bar not laid out");
		expect(centre.x + centre.width, `${width}x${height}`).toBeLessThanOrEqual(
			share.x,
		);

		const toggle = page.getByRole("button", { name: "Margin", exact: true });
		if ((await toggle.getAttribute("aria-pressed")) !== "true")
			await toggle.click();
		await expect(margin).toBeVisible();
		if ((await margin.getAttribute("data-drawer")) === "true") {
			// Over the page, it says how to close it, and Escape does.
			await expect(
				margin.getByRole("button", { name: "Close margin" }),
			).toBeInViewport();
			// Escape works with the cursor in the script.
			await scriptEditor(page).getByText("Meera waits").click();
			await page.keyboard.press("Escape");
			await expect(margin).toHaveCount(0);
		} else {
			const sheet = await page.locator(".script-page").boundingBox();
			const side = await margin.boundingBox();
			if (!sheet || !side) throw new Error("not laid out");
			expect(sheet.x + sheet.width).toBeLessThanOrEqual(side.x);
			await toggle.click();
			await expect(margin).toHaveCount(0);
		}
	}
});

test("a dialog opened on the script page is drawn above the editor toolbar and the bar", async ({
	browser,
}) => {
	const person = await signUp(browser, "Stack");
	const { page, context } = person;
	await page.setViewportSize({ width: 1280, height: 720 });
	const projectId = await createProject(person, "Overlap");
	await openScript(page, projectId);

	const toolbar = page.getByRole("toolbar", { name: "Script tools" });
	await expect(toolbar).toBeVisible();
	await toolbar.getByRole("button", { name: "Title page" }).click();
	const dialog = page.getByRole("dialog", { name: "Title page" });
	await expect(dialog).toBeVisible();

	// Every point of the toolbar and the bar is covered by the dialog or its backdrop. A modal
	// dialog turns off pointer events on the page behind it, which would hide a stacking bug
	// from elementFromPoint, so they are turned back on while measuring.
	const covered = await page.evaluate(() => {
		const results: boolean[] = [];
		const previous = document.body.style.pointerEvents;
		document.body.style.pointerEvents = "auto";
		for (const selector of ['[role="toolbar"]', "header"]) {
			const element = document.querySelector(selector);
			if (!element) return [false];
			const rect = element.getBoundingClientRect();
			for (const fx of [0.1, 0.5, 0.9]) {
				const hit = document.elementFromPoint(
					rect.left + rect.width * fx,
					rect.top + rect.height / 2,
				);
				results.push(hit !== null && !element.contains(hit));
			}
		}
		document.body.style.pointerEvents = previous;
		return results;
	});
	expect(covered.every(Boolean)).toBe(true);

	// The Close button sits where the toolbar is; a click on it reaches the dialog.
	await dialog.getByRole("button", { name: "Close" }).click();
	await expect(dialog).toBeHidden();
	await context.close();
});

test("a toast is drawn above an open dialog", async ({ browser }) => {
	const person = await signUp(browser, "Toasty");
	const { page, context } = person;
	const projectId = await createProject(person, "Notice");
	await openScript(page, projectId);
	await page.getByRole("banner").getByRole("button", { name: "Share" }).click();
	await expect(page.getByRole("dialog", { name: "Members" })).toBeVisible();
	const order = await page.evaluate(() => {
		const z = (selector: string) => {
			const element = document.querySelector(selector);
			return element ? Number(getComputedStyle(element).zIndex) : Number.NaN;
		};
		return {
			dialog: z('[role="dialog"]'),
			toast: z('[role="region"][aria-label^="Notification"] ol'),
		};
	});
	expect(order.toast).toBeGreaterThan(order.dialog);
	await context.close();
});

test("the Desk offers the same export items, and its Fountain export has the script in it", async ({
	browser,
}) => {
	const person = await signUp(browser, "Exports");
	const { page, context } = person;
	const projectId = await createProject(person, "Two Rooms");
	await openScript(page, projectId);
	await scriptEditor(page).click();
	await page.keyboard.type("INT. KITCHEN - NIGHT");
	await page.keyboard.press("Enter");
	await page.keyboard.type("The kettle boils.");
	await expect(saveStatus(page)).toHaveText("Saved");

	const bar = page.getByRole("banner");
	await bar.getByRole("button", { name: "Export", exact: true }).click();
	const onScript = await page.getByRole("menuitem").allTextContents();
	await page.keyboard.press("Escape");

	await bar.getByRole("link", { name: "Desk" }).click();
	await expect(page.getByRole("application", { name: "Board" })).toBeVisible();
	await bar.getByRole("button", { name: "Export", exact: true }).click();
	await expect(
		page.getByRole("menuitem", { name: "Export Fountain" }),
	).toBeEnabled();
	expect(await page.getByRole("menuitem").allTextContents()).toEqual(onScript);

	const downloading = page.waitForEvent("download");
	await page.getByRole("menuitem", { name: "Export Fountain" }).click();
	const download = await downloading;
	const text = await readFile(await download.path(), "utf8");
	expect(text).toContain("INT. KITCHEN - NIGHT");
	expect(text).toContain("The kettle boils.");
	await context.close();
});
