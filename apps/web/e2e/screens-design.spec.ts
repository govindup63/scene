import { expect, test } from "@playwright/test";
import { BASE_URL, createProject, openScript, signUp } from "./helpers";

const shortcutSheet = (page: import("@playwright/test").Page) =>
	page.getByRole("dialog", { name: "Keyboard shortcuts" });

test("the project list says a project just created was edited just now", async ({
	browser,
}) => {
	const person = await signUp(browser, "Lister");
	const { page, context } = person;
	await createProject(person, "Fresh Pages");
	await page.goto("/");
	const row = page.getByRole("link", { name: /Fresh Pages/ });
	await expect(row).toBeVisible();
	await expect(row.locator("time")).toHaveText(/^(just now|1 minute ago)$/);
	await context.close();
});

test("? opens the shortcut sheet, Escape closes it, and ? still types in a field", async ({
	browser,
}) => {
	const { page, context } = await signUp(browser, "Keys");
	await page.goto("/");
	await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
	await expect(page.getByRole("button", { name: "New project" })).toBeVisible();

	await page.keyboard.press("?");
	await expect(shortcutSheet(page)).toBeVisible();
	for (const group of ["Script", "Desk", "General"])
		await expect(
			shortcutSheet(page).getByRole("heading", { name: group }),
		).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(shortcutSheet(page)).toBeHidden();

	await page.getByRole("button", { name: "New project" }).click();
	const name = page
		.getByRole("dialog", { name: "New project" })
		.getByLabel("Name");
	await name.pressSequentially("Why?");
	await expect(name).toHaveValue("Why?");
	await expect(shortcutSheet(page)).toHaveCount(0);
	await context.close();
});

test("the sign-in heading is a scene heading in Courier Prime, named Sign in", async ({
	page,
}) => {
	await page.goto("/sign-in");
	const heading = page.getByRole("heading", { name: "Sign in", level: 1 });
	await expect(heading).toHaveText("INT. SCENE - SIGN IN");
	const family = await heading.evaluate(
		(element) => getComputedStyle(element).fontFamily,
	);
	expect(family).toContain("Courier Prime");
});

test("a toast sits above an open dialog, and Escape closes the dialog, not the toast", async ({
	browser,
}) => {
	const person = await signUp(browser, "Copier");
	const { page, context } = person;
	await context.grantPermissions(["clipboard-read", "clipboard-write"], {
		origin: BASE_URL,
	});
	const projectId = await createProject(person, "Copy That");
	await openScript(page, projectId);
	await page.getByRole("banner").getByRole("button", { name: "Share" }).click();
	await page.getByRole("button", { name: "Invite people" }).click();
	const invite = page.getByRole("dialog", { name: "Invite people" });
	await invite.getByRole("button", { name: "Create link" }).click();
	await invite.getByRole("button", { name: "Copy link" }).click();

	const toast = page
		.getByRole("region", { name: /Notification/ })
		.getByRole("listitem")
		.filter({ hasText: "Invitation link copied." });
	await expect(toast).toBeVisible();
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

	await page.keyboard.press("Escape");
	await expect(invite).toBeHidden();
	await expect(toast).toBeVisible();
	await context.close();
});

test("with reduced motion, opening a dialog runs no animation", async ({
	browser,
}) => {
	const { page, context } = await signUp(browser, "Still");
	await page.emulateMedia({ reducedMotion: "reduce" });
	await page.goto("/");
	await page.getByRole("button", { name: "New project" }).click();
	const dialog = page.getByRole("dialog", { name: "New project" });
	await expect(dialog).toBeVisible();
	const motion = await dialog.evaluate((element) => ({
		duration: getComputedStyle(element).animationDuration,
		running: document
			.getAnimations()
			.filter((animation) => animation.playState === "running").length,
		opacity: getComputedStyle(element).opacity,
	}));
	expect(motion).toEqual({ duration: "0s", running: 0, opacity: "1" });
	await context.close();
});
