import { expect, type Locator, type Page, test } from "@playwright/test";
import {
	addMember,
	createProject,
	openScript,
	type Person,
	scriptEditor,
	send,
	signInAdmin,
	signUp,
} from "./helpers";

// The Reader on the page: notes in the margin and the blue pencil, against the scripted model
// (apps/server/src/reader/model/scripted.ts). It notes each line holding PLANTED-PROBLEM, and
// offers "Other way 1." to "Other way 3." as alternatives.

async function connectScripted(admin: Person) {
	const response = await send(admin.context, "PUT", "/api/admin/reader", {
		kind: "scripted",
		model: "scripted",
	});
	expect(response.status(), await response.text()).toBe(200);
}

async function turnOn(owner: Person, projectId: string) {
	const response = await send(
		owner.context,
		"PUT",
		`/api/projects/${projectId}/reader`,
		{ enabled: true },
	);
	expect(response.status(), await response.text()).toBe(200);
}

// The script's own lines, as "type:text": not a suggestion drawn beneath them.
async function lines(page: Page): Promise<string[]> {
	return scriptEditor(page)
		.locator(":scope > p[data-element]")
		.evaluateAll((nodes) =>
			nodes.map((node) => {
				const copy = node.cloneNode(true) as Element;
				for (const caret of copy.querySelectorAll(
					".collaboration-carets__caret",
				))
					caret.remove();
				return `${node.getAttribute("data-element")}:${copy.textContent ?? ""}`;
			}),
		);
}

function line(page: Page, text: string | RegExp): Locator {
	return scriptEditor(page).locator(":scope > p", { hasText: text });
}

function marks(page: Page): Locator {
	return scriptEditor(page).locator(".reader-note-mark");
}

function readerButton(page: Page) {
	return page.getByRole("button", { name: /^Reader(, \d+ open notes?)?$/ });
}

// Two scenes; Meera's line in the first has a planted problem.
async function writeScript(page: Page) {
	await scriptEditor(page).click();
	const keys = page.keyboard;
	await keys.type("int. kitchen - night");
	await keys.press("Enter");
	await keys.type("Meera opens the drawer.");
	await keys.press("Enter");
	await keys.press("Tab");
	await keys.type("MEERA");
	await keys.press("Enter");
	await keys.type("Ravi took the key. PLANTED-PROBLEM");
	await keys.press("Enter");
	await keys.press("Enter");
	await keys.type("ext. street - day");
	await keys.press("Enter");
	await keys.type("Ravi runs.");
	await expect(page.locator("footer").getByRole("status")).toHaveText("Saved");
}

async function project(browser: Parameters<typeof signUp>[0]) {
	const admin = await signInAdmin(browser);
	await connectScripted(admin);
	const owner = await signUp(browser, "Asha");
	const projectId = await createProject(owner, "The Drawer");
	await turnOn(owner, projectId);
	const other = await signUp(browser, "Ravi");
	await addMember(owner, projectId, other, "editor");
	return { owner, other, projectId };
}

// Presses Shift-Tab (or Tab) until `target` has focus.
async function tabTo(page: Page, target: Locator, back = true) {
	for (let i = 0; i < 30; i++) {
		if (await target.evaluate((node) => node === document.activeElement))
			return;
		await page.keyboard.press(back ? "Shift+Tab" : "Tab");
	}
	await expect(target).toBeFocused();
}

test.describe("User Story 3: notes in the margin", () => {
	test("reads a scene, marks the line, keeps the mark on its line, shows a second person, and resolves", async ({
		browser,
	}) => {
		const { owner, other, projectId } = await project(browser);
		const { page } = owner;
		await openScript(page, projectId);
		await writeScript(page);
		await openScript(other.page, projectId);

		// Read the first scene from a line in it.
		await line(page, "Meera opens").click();
		await readerButton(page).click();
		const notes = page.getByRole("region", { name: "Notes" });
		await notes.getByRole("button", { name: "Read this scene" }).click();
		await expect(
			notes.getByText(/^1 new note\. Read the script/),
		).toBeVisible();
		const card = notes.getByRole("article", {
			name: "This contradicts what came before.",
		});
		await expect(card).toContainText("Continuity");
		await expect(card).toContainText("Ravi took the key. PLANTED-PROBLEM");
		await expect(card).toContainText("Asha");
		await expect(notes.getByRole("heading", { level: 3 })).toHaveText(
			/INT\. KITCHEN - NIGHT/i,
		);

		// One stroke, in the right margin beside that line, and nothing in the text.
		await expect(marks(page)).toHaveCount(1);
		await expect(
			line(page, "PLANTED-PROBLEM").locator(".reader-note-mark"),
		).toHaveCount(1);
		const sheet = await scriptEditor(page).boundingBox();
		const stroke = await marks(page).boundingBox();
		const text = await line(page, "PLANTED-PROBLEM").boundingBox();
		if (!sheet || !stroke || !text) throw new Error("not laid out");
		expect(stroke.x).toBeGreaterThan(sheet.x + sheet.width - 6 * 16);
		expect(stroke.x + stroke.width).toBeLessThan(sheet.x + sheet.width);
		expect(Math.abs(stroke.y - text.y)).toBeLessThan(8);
		expect(await lines(page)).toContain(
			"dialogue:Ravi took the key. PLANTED-PROBLEM",
		);
		await expect(readerButton(page)).toHaveAccessibleName(
			"Reader, 1 open notes",
		);

		// The other person sees the same note and its mark, and who asked.
		await expect(marks(other.page)).toHaveCount(1);
		await readerButton(other.page).click();
		await expect(
			other.page.getByRole("article", {
				name: "This contradicts what came before.",
			}),
		).toContainText("Asha");

		// Lines added above move the mark with its line.
		await line(page, "Meera opens").click();
		await page.keyboard.press("End");
		await page.keyboard.press("Enter");
		await page.keyboard.type("Rain on the roof.");
		await page.keyboard.press("Enter");
		await page.keyboard.type("Thunder.");
		await expect(line(other.page, "Thunder.")).toBeVisible();
		await expect(
			line(page, "PLANTED-PROBLEM").locator(".reader-note-mark"),
		).toHaveCount(1);
		await expect(
			line(other.page, "PLANTED-PROBLEM").locator(".reader-note-mark"),
		).toHaveCount(1);

		// Hovering the mark shows the note; activating it chooses the card.
		await marks(page).hover();
		await expect(page.getByRole("tooltip")).toContainText(
			"This contradicts what came before.",
		);
		await marks(page).click();
		await expect(card).toHaveAttribute("aria-current", "true");
		await expect(
			card.getByRole("button", { name: /This contradicts/ }),
		).toBeFocused();
		// From the keyboard, focus shows the note too, and Enter chooses it.
		await marks(page).focus();
		await expect(page.getByRole("tooltip")).toContainText("This contradicts");
		await page.keyboard.press("Enter");
		await expect(
			card.getByRole("button", { name: /This contradicts/ }),
		).toBeFocused();

		// Resolving takes the mark away for both, and Show resolved brings the card back.
		await card.getByRole("button", { name: "Resolve" }).click();
		await expect(marks(page)).toHaveCount(0);
		await expect(marks(other.page)).toHaveCount(0);
		await expect(card).toHaveCount(0);
		await notes.getByRole("button", { name: "Show resolved" }).click();
		await expect(card).toContainText("Resolved");
		await expect(readerButton(page)).toHaveAccessibleName("Reader");
	});

	test("works from the keyboard alone", async ({ browser }) => {
		const { owner, projectId } = await project(browser);
		const { page } = owner;
		await openScript(page, projectId);
		await writeScript(page);

		// With no text selected, Mod-J in a line opens the Reader.
		await page.keyboard.press("ControlOrMeta+j");
		const field = page.getByPlaceholder("Ask about your script");
		await expect(field).toBeFocused();
		const readScript = page.getByRole("button", { name: "Read the script" });
		await tabTo(page, readScript);
		await page.keyboard.press("Enter");
		const card = page.getByRole("article", {
			name: "This contradicts what came before.",
		});
		await expect(card).toBeVisible();

		// Choosing the note goes to its line, and the keyboard stays with the note.
		const choose = card.getByRole("button", { name: /This contradicts/ });
		await tabTo(page, choose, false);
		await page.keyboard.press("Enter");
		await expect(choose).toBeFocused();
		await expect(page.locator(".reader-cited")).toContainText(
			"PLANTED-PROBLEM",
		);
		await page.keyboard.press("Tab");
		await expect(card.getByRole("button", { name: "Resolve" })).toBeFocused();
		await page.keyboard.press("Enter");
		await expect(marks(page)).toHaveCount(0);
		// With no notes left, focus goes to the top of the notes.
		await expect(
			page.getByRole("button", { name: "Read this scene" }),
		).toBeFocused();

		// Read again: a resolved note is not raised again for its unchanged line.
		await page.keyboard.press("Enter");
		await expect(page.getByText(/^No new notes\./)).toBeVisible();
	});
});

test.describe("User Story 4: blue pencil, when asked", () => {
	test("alternatives show beneath the line without touching the script or reaching anyone else; accept, then undo", async ({
		browser,
	}) => {
		const { owner, other, projectId } = await project(browser);
		const { page } = owner;
		await openScript(page, projectId);
		await writeScript(page);
		await openScript(other.page, projectId);
		const before = await lines(page);
		await expect.poll(() => lines(other.page)).toEqual(before);

		// Select Meera's line and ask for other ways to say it.
		await line(page, "PLANTED-PROBLEM").evaluate((node) => {
			const range = document.createRange();
			range.selectNodeContents(node);
			const selection = window.getSelection();
			selection?.removeAllRanges();
			selection?.addRange(range);
		});
		await page.keyboard.press("ControlOrMeta+j");
		const popover = page.getByRole("dialog", { name: "Blue pencil" });
		await expect(
			popover.getByRole("textbox", { name: "Tell the Reader what to do" }),
		).toBeFocused();
		await popover
			.getByRole("button", { name: "Other ways to say this" })
			.click();

		const suggestion = scriptEditor(page).locator(".reader-suggestion");
		const options = suggestion.getByRole("option");
		await expect(options).toHaveCount(3);
		await expect(options.first()).toHaveText("Other way 1.");
		await expect(options.first().locator("p")).toHaveAttribute(
			"data-element",
			"dialogue",
		);
		// It sits beneath the line it is for, in pencil, and the script is as it was.
		const under = await line(page, "PLANTED-PROBLEM").boundingBox();
		const box = await suggestion.boundingBox();
		expect(box?.y ?? 0).toBeGreaterThan(under?.y ?? 0);
		const colours = await suggestion.evaluate((node) => {
			const probe = document.createElement("span");
			probe.style.color = "var(--color-pencil)";
			node.append(probe);
			const pencil = getComputedStyle(probe).color;
			probe.remove();
			return { text: getComputedStyle(node).color, pencil };
		});
		expect(colours.text).toBe(colours.pencil);
		expect(await lines(page)).toEqual(before);
		await page.waitForTimeout(500);
		expect(await lines(other.page)).toEqual(before);
		await expect(
			scriptEditor(other.page).locator(".reader-suggestion"),
		).toHaveCount(0);
		await expect(other.page.getByText("Other way 1.")).toHaveCount(0);

		// Choose the second with Down and accept it with Mod-Enter.
		await page.keyboard.press("ArrowDown");
		await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
		await page.keyboard.press("ControlOrMeta+Enter");
		await expect(suggestion).toHaveCount(0);
		const accepted = before.map((entry) =>
			entry.includes("PLANTED-PROBLEM") ? "dialogue:Other way 2." : entry,
		);
		await expect.poll(() => lines(page)).toEqual(accepted);
		await expect.poll(() => lines(other.page)).toEqual(accepted);

		// One undo brings the original back, for everyone.
		await page.keyboard.press("ControlOrMeta+z");
		await expect.poll(() => lines(page)).toEqual(before);
		await expect.poll(() => lines(other.page)).toEqual(before);
	});

	test("discards when the text changes underneath it, and the whole flow works from the keyboard", async ({
		browser,
	}) => {
		const { owner, other, projectId } = await project(browser);
		const { page } = owner;
		await openScript(page, projectId);
		await writeScript(page);
		await openScript(other.page, projectId);

		// The toolbar's Blue pencil opens it too.
		await line(page, "Meera opens").click();
		await page.getByRole("button", { name: "Blue pencil" }).click();
		await expect(
			page.getByRole("dialog", { name: "Blue pencil" }),
		).toBeVisible();
		await page.keyboard.press("Escape");
		await expect(page.getByRole("dialog", { name: "Blue pencil" })).toHaveCount(
			0,
		);
		await expect(scriptEditor(page)).toBeFocused();

		// The cursor in a line: Mod-Shift-J, an instruction, Enter.
		await page.keyboard.press("ControlOrMeta+Shift+j");
		await page.keyboard.type("shorter");
		await page.keyboard.press("Enter");
		const suggestion = scriptEditor(page).locator(".reader-suggestion");
		await expect(suggestion.getByRole("option")).toHaveCount(1);
		await expect(scriptEditor(page)).toBeFocused();

		// Escape discards it and changes nothing.
		const before = await lines(page);
		await page.keyboard.press("Escape");
		await expect(suggestion).toHaveCount(0);
		expect(await lines(page)).toEqual(before);

		// Tighten, then a collaborator edits the line: the suggestion is put away.
		await page.keyboard.press("ControlOrMeta+Shift+j");
		await page.keyboard.press("Shift+Tab");
		await page.keyboard.press("Shift+Tab");
		await expect(page.getByRole("button", { name: "Tighten" })).toBeFocused();
		await page.keyboard.press("Enter");
		await expect(suggestion.getByRole("option")).toHaveCount(1);
		await line(other.page, "Meera opens").click();
		await other.page.keyboard.press("End");
		await other.page.keyboard.type(" Slowly.");
		await expect(suggestion).toHaveCount(0);
		await expect(
			page.getByText("The text changed, so the suggestion was put away."),
		).toBeVisible();

		// Continue from here at the end of the first scene, accepted from the keyboard.
		await line(page, "PLANTED-PROBLEM").click();
		await page.keyboard.press("End");
		await page.keyboard.press("ControlOrMeta+Shift+j");
		await page.keyboard.press("Shift+Tab");
		await expect(
			page.getByRole("button", { name: "Continue from here" }),
		).toBeFocused();
		await page.keyboard.press("Enter");
		await expect(suggestion.getByRole("option")).toHaveCount(1);
		await page.keyboard.press("ControlOrMeta+Enter");
		await expect(suggestion).toHaveCount(0);
		const after = await lines(page);
		const at = after.findIndex((entry) => entry.includes("PLANTED-PROBLEM"));
		expect(after[at + 1]).toMatch(/^action:/);
		expect(after[at + 2]).toBe("character:MEERA");
		expect(after[at + 3]).toMatch(/^dialogue:/);
	});

	test("works in focus mode", async ({ browser }) => {
		const { owner, projectId } = await project(browser);
		const { page } = owner;
		await openScript(page, projectId);
		await writeScript(page);
		await line(page, "Meera opens").click();
		await page.keyboard.press("ControlOrMeta+Shift+f");
		await page.keyboard.press("ControlOrMeta+Shift+j");
		await page
			.getByRole("dialog", { name: "Blue pencil" })
			.getByRole("button", { name: "Other ways to say this" })
			.click();
		const suggestion = scriptEditor(page).locator(".reader-suggestion");
		await expect(suggestion.getByRole("option")).toHaveCount(3);
		// Escape puts the suggestion away and stays in focus mode.
		await page.keyboard.press("Escape");
		await expect(suggestion).toHaveCount(0);
		await expect(
			page.getByRole("button", { name: "Leave focus mode" }),
		).toBeVisible();
	});
});
