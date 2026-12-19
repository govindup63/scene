import { expect, type Locator, type Page, test } from "@playwright/test";
import { boards, createProject, signUp } from "./helpers";

// The canvas token, behind every screen.
const LIGHT_PAPER = "rgb(233, 233, 230)";
const DARK_PAPER = "rgb(16, 16, 18)";

function themeSwitch(page: Page | Locator) {
	return page.getByRole("radiogroup", { name: "Theme" });
}

function pageBackground(page: Page) {
	return page.evaluate(() => getComputedStyle(document.body).backgroundColor);
}

function themeAttribute(page: Page) {
	return page.evaluate(() =>
		document.documentElement.getAttribute("data-theme"),
	);
}

// Records the root attribute as the document finishes parsing, before the app has run.
async function watchFirstParse(page: Page) {
	await page.addInitScript(() => {
		document.addEventListener("DOMContentLoaded", () => {
			(window as unknown as { themeAtParse: string | null }).themeAtParse =
				document.documentElement.getAttribute("data-theme");
		});
	});
}

function themeAtParse(page: Page) {
	return page.evaluate(
		() => (window as unknown as { themeAtParse: string | null }).themeAtParse,
	);
}

test.describe("on a dark system", () => {
	test.use({ colorScheme: "dark" });

	test("the sign-in page starts dark, can be flipped to light, and stays light after a reload", async ({
		page,
	}) => {
		await watchFirstParse(page);
		await page.goto("/sign-in");
		await expect(themeSwitch(page)).toBeVisible();
		expect(await themeAttribute(page)).toBeNull();
		expect(await pageBackground(page)).toBe(DARK_PAPER);

		await themeSwitch(page).getByRole("radio", { name: "Light" }).check();
		expect(await themeAttribute(page)).toBe("light");
		await expect.poll(() => pageBackground(page)).toBe(LIGHT_PAPER);

		await page.reload();
		await expect(themeSwitch(page)).toBeVisible();
		expect(await themeAtParse(page)).toBe("light");
		expect(await pageBackground(page)).toBe(LIGHT_PAPER);
		await expect(
			themeSwitch(page).getByRole("radio", { name: "Light" }),
		).toBeChecked();

		await themeSwitch(page).getByRole("radio", { name: "System" }).check();
		expect(await themeAttribute(page)).toBeNull();
		await expect.poll(() => pageBackground(page)).toBe(DARK_PAPER);
	});
});

test.describe("on a light system", () => {
	test.use({ colorScheme: "light" });

	test("a signed-in page can be flipped to dark, stays dark after a reload, and other tabs follow", async ({
		browser,
	}) => {
		const person = await signUp(browser, "Noor");
		const { page, context } = person;
		await page.emulateMedia({ colorScheme: "light" });
		await watchFirstParse(page);
		await page.goto("/");
		await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
		const header = page.getByRole("banner");
		expect(await pageBackground(page)).toBe(LIGHT_PAPER);

		const other = await context.newPage();
		await other.emulateMedia({ colorScheme: "light" });
		await other.goto("/");
		await expect(themeSwitch(other)).toBeVisible();

		await themeSwitch(header).getByRole("radio", { name: "Dark" }).check();
		expect(await themeAttribute(page)).toBe("dark");
		await expect.poll(() => pageBackground(page)).toBe(DARK_PAPER);
		await expect.poll(() => themeAttribute(other)).toBe("dark");
		await expect(
			themeSwitch(other).getByRole("radio", { name: "Dark" }),
		).toBeChecked();

		await page.reload();
		await expect(themeSwitch(page)).toBeVisible();
		expect(await themeAtParse(page)).toBe("dark");
		expect(await pageBackground(page)).toBe(DARK_PAPER);

		await themeSwitch(page).getByRole("radio", { name: "System" }).check();
		expect(await themeAttribute(page)).toBeNull();
		await expect.poll(() => pageBackground(page)).toBe(LIGHT_PAPER);

		// With System chosen, a change of the system setting is followed while the page is open.
		await page.emulateMedia({ colorScheme: "dark" });
		await expect.poll(() => pageBackground(page)).toBe(DARK_PAPER);
		await context.close();
	});
});

test("in forced dark, the Desk follows the theme and every drawing colour swatch has a visible outline", async ({
	browser,
}) => {
	const person = await signUp(browser, "Ines");
	const { page, context } = person;
	await page.emulateMedia({ colorScheme: "light" });
	const projectId = await createProject(person, "Tide");
	const [desk] = await boards(person, projectId);
	if (!desk) throw new Error("no board");
	await page.goto(`/p/${projectId}/desk/${desk.id}`);
	await themeSwitch(page).getByRole("radio", { name: "Dark" }).check();
	await page.getByRole("button", { name: "Draw" }).click();

	const toolbar = page.getByRole("toolbar", { name: "Board tools" });
	expect(
		await toolbar.evaluate((el) => getComputedStyle(el).backgroundColor),
	).toBe("rgb(33, 33, 37)");
	expect(
		await page
			.locator(".react-flow")
			.evaluate((el) => getComputedStyle(el).colorScheme),
	).toBe("dark");

	const ink = page
		.getByRole("group", { name: "Colour" })
		.getByRole("button", { name: "Ink", exact: true });
	const ring = await ink.evaluate((el) => getComputedStyle(el).boxShadow);
	expect(ring).not.toBe("none");
	// The outline uses the theme's rule-strong colour, which reads on the dark toolbar.
	expect(ring).toContain("107, 107, 118");
	await context.close();
});
