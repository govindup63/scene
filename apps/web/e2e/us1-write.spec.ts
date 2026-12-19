import { expect, test } from "@playwright/test";
import {
	createProject,
	openScript,
	password,
	saveStatus,
	scriptEditor,
	scriptLines,
	signUp,
	uniqueEmail,
} from "./helpers";

// Quickstart scenario 1 and User Story 1.
test("a new writer signs up, creates a film, and writes a scene by keyboard that survives a reload", async ({
	page,
}) => {
	await page.goto("/sign-up");
	await page.getByLabel("Name").fill("Asha Rao");
	await page.getByLabel("Email").fill(uniqueEmail("asha"));
	await page.getByLabel("Password").fill(password());
	await page.getByRole("button", { name: "Create account" }).click();

	await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
	await page.getByRole("button", { name: "New project" }).click();
	await page.getByLabel("Name").fill("Monsoon");
	await expect(page.getByRole("radio", { name: /Film/ })).toBeChecked();
	await page.getByRole("button", { name: "Create project" }).click();

	// An empty script with the cursor ready: typing goes straight in.
	const editor = scriptEditor(page);
	await expect(editor).toBeFocused();
	await expect(editor).toHaveAttribute("data-format", "film");
	await expect(saveStatus(page)).toHaveText("Saved");

	const keys = page.keyboard;
	await keys.type("int. kitchen - night");
	await keys.press("Enter");
	await keys.type("Rain hammers the window. A kettle starts to whistle.");
	await keys.press("Enter");
	await keys.press("Tab");
	await keys.type("arjun");
	await keys.press("Enter");
	await keys.press("Tab");
	await keys.type("not looking up");
	await keys.press("Enter");
	await keys.type("You left the gas on again.");
	await keys.press("Enter");
	await keys.type("He turns it off.");

	expect(await scriptLines(page)).toEqual([
		"scene_heading:int. kitchen - night",
		"action:Rain hammers the window. A kettle starts to whistle.",
		"character:arjun",
		"parenthetical:not looking up",
		"dialogue:You left the gas on again.",
		"action:He turns it off.",
	]);

	// The heading reads upper case and the cue sits over the dialogue column. innerText, unlike
	// textContent, shows the text as styled, upper-casing included.
	const shown = (node: HTMLElement | SVGElement) =>
		// biome-ignore lint/performance/useDomNodeTextContent: the styled text is what is checked
		(node as HTMLElement).innerText;
	const heading = editor.locator('p[data-element="scene_heading"]');
	expect(await heading.evaluate(shown)).toBe("INT. KITCHEN - NIGHT");
	const cue = editor.locator('p[data-element="character"]');
	expect(await cue.evaluate(shown)).toBe("ARJUN");
	const cueBox = await cue.boundingBox();
	const actionBox = await editor
		.locator('p[data-element="action"]')
		.first()
		.boundingBox();
	const dialogueBox = await editor
		.locator('p[data-element="dialogue"]')
		.boundingBox();
	if (!cueBox || !actionBox || !dialogueBox) throw new Error("no layout");
	expect(cueBox.x).toBeGreaterThan(dialogueBox.x);
	expect(dialogueBox.x).toBeGreaterThan(actionBox.x);

	// A second cue that starts with AR is offered ARJUN.
	await keys.press("Enter");
	await keys.press("Tab");
	await keys.type("AR");
	const completions = page.getByRole("listbox", { name: "Characters" });
	await expect(
		completions.getByRole("option", { name: "ARJUN" }),
	).toBeVisible();
	await keys.press("Enter");
	await keys.press("Enter");
	await keys.type("Fine.");

	await expect(saveStatus(page)).toHaveText("Saved");
	const scenes = page.getByRole("complementary", { name: "Scenes" });
	await expect(scenes.getByRole("button")).toHaveCount(1);
	await expect(scenes.getByRole("button")).toHaveAccessibleName(
		/int\. kitchen - night/i,
	);
	await expect(page.getByText("About 1 page")).toBeVisible();

	const before = await scriptLines(page);
	expect(before.at(-2)).toBe("character:ARJUN");

	// Close the tab without saving and come back.
	const url = page.url();
	const context = page.context();
	await page.close();
	const again = await context.newPage();
	await again.goto(url);
	await expect(scriptEditor(again)).toBeVisible();
	await expect.poll(() => scriptLines(again)).toEqual(before);
});

test("the scene list jumps to a scene and the page count follows the length", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Meera");
	const projectId = await createProject(writer, "Long night");
	const { page } = writer;
	await openScript(page, projectId);
	const keys = page.keyboard;
	await scriptEditor(page).click();
	for (let scene = 1; scene <= 12; scene++) {
		await keys.type(`ext. road ${scene} - day`);
		await keys.press("Enter");
		for (let line = 0; line < 4; line++) {
			await keys.type(
				"A long line of action that fills most of the page width as it goes.",
			);
			await keys.press("Enter");
		}
	}
	await expect(saveStatus(page)).toHaveText("Saved");
	const scenes = page.getByRole("complementary", { name: "Scenes" });
	await expect(scenes.getByRole("button")).toHaveCount(12);
	await expect(page.getByText(/About [2-9] pages/)).toBeVisible();

	await scenes.getByRole("button", { name: /ext\. road 2 - day/i }).click();
	await expect(
		scenes.getByRole("button", { name: /ext\. road 2 - day/i }),
	).toHaveAttribute("aria-current", "location");
	// The cursor is now at the start of that heading.
	await expect(scriptEditor(page)).toBeFocused();
	await keys.type("X");
	expect((await scriptLines(page))[5]).toBe("scene_heading:Xext. road 2 - day");
});

test("each script format lays out its own page", async ({ browser }) => {
	const writer = await signUp(browser, "Kabir");
	for (const format of ["film", "tv", "stage", "audio"]) {
		const projectId = await createProject(writer, `A ${format} piece`, format);
		await openScript(writer.page, projectId);
		await expect(scriptEditor(writer.page)).toHaveAttribute(
			"data-format",
			format,
		);
	}
});
