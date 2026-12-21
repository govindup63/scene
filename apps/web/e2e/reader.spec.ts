import { expect, type Page, test } from "@playwright/test";
import {
	addMember,
	boards,
	createProject,
	openScript,
	type Person,
	scriptEditor,
	send,
	signInAdmin,
	signUp,
} from "./helpers";

// Every test here uses the scripted stand-in model, whose rules are at the top of
// apps/server/src/reader/model/scripted.ts. The connection is instance-wide, so each test sets
// it as it needs it.

async function connect(admin: Person, kind: "scripted" | null) {
	const response = await send(
		admin.context,
		"PUT",
		"/api/admin/reader",
		kind ? { kind, model: "scripted" } : { kind: null },
	);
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

function readerButton(page: Page) {
	return page.getByRole("button", { name: "Reader", exact: true });
}

function askField(page: Page) {
	return page.getByPlaceholder("Ask about your script");
}

// A short scene: the brass key is in the drawer, and Meera says so.
async function writeScene(page: Page) {
	await scriptEditor(page).click();
	const keys = page.keyboard;
	await keys.type("int. kitchen - night");
	await keys.press("Enter");
	await keys.type(
		"Meera opens the drawer. The brass key lies under the spoons.",
	);
	await keys.press("Enter");
	await keys.press("Tab");
	await keys.type("MEERA");
	await keys.press("Enter");
	await keys.type("Nobody touches the brass key until Ravi comes home.");
	await expect(page.locator("footer").getByRole("status")).toHaveText("Saved");
}

test.describe("User Story 1: turning the Reader on, knowingly", () => {
	test("no model connected: a member sees no Reader control; an admin is pointed to the admin page", async ({
		browser,
	}) => {
		const admin = await signInAdmin(browser);
		await connect(admin, null);
		const writer = await signUp(browser, "Writer");
		const projectId = await createProject(writer, "Unread");
		await openScript(writer.page, projectId);
		await expect(
			writer.page.getByRole("button", { name: "Title page" }),
		).toBeVisible();
		await expect(readerButton(writer.page)).toHaveCount(0);
		await writer.page.keyboard.press("ControlOrMeta+j");
		await expect(
			writer.page.getByRole("radiogroup", { name: "Panel" }),
		).toHaveCount(0);
		const [desk] = await boards(writer, projectId);
		await writer.page.goto(`/p/${projectId}/desk/${desk?.id}`);
		await expect(writer.page.getByText("Saved")).toBeVisible();
		await expect(readerButton(writer.page)).toHaveCount(0);

		const adminProject = await createProject(admin, "Admin's");
		await openScript(admin.page, adminProject);
		await readerButton(admin.page).click();
		const popover = admin.page.getByRole("dialog");
		await expect(popover).toContainText("No model is connected");
		await popover.getByRole("link", { name: /admin page/ }).click();
		await expect(admin.page).toHaveURL(/\/admin#reader$/);
		await expect(
			admin.page.getByRole("heading", { name: "Reader", level: 2 }),
		).toBeVisible();
	});

	test("an admin saves a key that is never shown again, and tests the connection", async ({
		browser,
	}) => {
		const admin = await signInAdmin(browser);
		await connect(admin, null);
		const { page } = admin;
		await page.goto("/admin#reader");
		const section = page.getByRole("region", { name: "Reader" });
		await section.getByRole("radio", { name: /OpenRouter/ }).check();
		const key = "sk-or-v1-e2e-not-a-real-key-4f2a";
		await section.getByLabel("API key").fill(key);
		await section.getByRole("button", { name: "Save connection" }).click();
		await expect(section.getByText(/Saved, ending 4f2a/).first()).toBeVisible();
		await expect(section.getByLabel("API key")).toHaveValue("");
		expect(await page.content()).not.toContain("e2e-not-a-real-key");
		await page.reload();
		await expect(section.getByText(/Saved, ending 4f2a/).first()).toBeVisible();
		expect(await page.content()).not.toContain("e2e-not-a-real-key");

		// The scripted model is offered once the server uses it.
		await connect(admin, "scripted");
		await page.reload();
		await expect(
			section.getByRole("radio", { name: /Scripted \(for tests\)/ }),
		).toBeChecked();
		await section.getByRole("button", { name: "Test connection" }).click();
		await expect(
			section.getByRole("status").filter({ hasText: /\S/ }),
		).toBeVisible();
	});

	test("an owner sees where the text goes before turning it on, and it stays off elsewhere", async ({
		browser,
	}) => {
		const admin = await signInAdmin(browser);
		await connect(admin, "scripted");
		const owner = await signUp(browser, "Owner");
		const on = await createProject(owner, "Switched on");
		const off = await createProject(owner, "Left off");
		const editor = await signUp(browser, "Editor");
		const viewer = await signUp(browser, "Viewer");
		await addMember(owner, on, editor, "editor");
		await addMember(owner, on, viewer, "viewer");

		// Before it is on, editors see that the owner has not turned it on.
		await openScript(editor.page, on);
		await readerButton(editor.page).click();
		await expect(
			editor.page.getByText("The owner has not turned the Reader on."),
		).toBeVisible();

		await openScript(owner.page, on);
		await readerButton(owner.page).click();
		const panel = owner.page.getByRole("complementary", { name: "Margin" });
		await expect(panel).toContainText(
			"Turning the Reader on sends this project's script and board text to",
		);
		await panel
			.getByRole("button", { name: "Turn on the Reader for this project" })
			.click();
		await expect(askField(owner.page)).toBeFocused();

		// Every open client hears of the change.
		await expect(askField(editor.page)).toBeVisible();

		// Members see the provider and model; only owners can turn it off.
		await editor.page.getByRole("button", { name: "Reader options" }).click();
		const menu = editor.page.getByRole("menu");
		await expect(menu).toContainText("scripted");
		await expect(menu.getByRole("menuitem", { name: "Turn off" })).toHaveCount(
			0,
		);
		await editor.page.keyboard.press("Escape");

		// A viewer can open the Reader but not ask.
		await openScript(viewer.page, on);
		await readerButton(viewer.page).click();
		await expect(
			viewer.page.getByText("Only editors and owners can ask the Reader."),
		).toBeVisible();
		await expect(askField(viewer.page)).toHaveCount(0);

		// The other project is still off.
		await openScript(owner.page, off);
		await readerButton(owner.page).click();
		await expect(
			owner.page.getByRole("button", {
				name: "Turn on the Reader for this project",
			}),
		).toBeVisible();
	});
});

test.describe("User Story 2: asking about your own story", () => {
	test("asks, follows a reference to the line from the keyboard, and asks a follow-up", async ({
		browser,
	}) => {
		const admin = await signInAdmin(browser);
		await connect(admin, "scripted");
		const writer = await signUp(browser, "Asker");
		const projectId = await createProject(writer, "The Drawer");
		await turnOn(writer, projectId);
		const { page } = writer;
		await openScript(page, projectId);
		await writeScene(page);

		await page.keyboard.press("ControlOrMeta+j");
		await expect(askField(page)).toBeFocused();
		await page.keyboard.type("Where is the brass key?");
		await page.keyboard.press("Enter");
		const answer = page.getByRole("article").last();
		await expect(answer).toContainText("It is in");
		await expect(answer.getByText(/^Read the script, 1 page/)).toBeVisible();
		const chips = answer.getByRole("button", { name: /^Sc\. 1/ });
		await expect(chips.first()).toBeVisible();
		const label = await chips.last().getAttribute("aria-label");

		// Back from the field to the last reference, then to its line.
		await askField(page).focus();
		await page.keyboard.press("Shift+Tab");
		await expect(chips.last()).toBeFocused();
		await page.keyboard.press("Enter");
		await expect(scriptEditor(page)).toBeFocused();
		const cited = page.locator(".reader-cited");
		await expect(cited).toHaveCount(1);
		if (label?.includes("MEERA"))
			await expect(cited).toContainText("Nobody touches the brass key");
		await expect(cited).toHaveCount(0, { timeout: 3000 });

		// A follow-up carries the conversation, and something absent is said to be absent.
		await page.keyboard.press("ControlOrMeta+j");
		await page.keyboard.type("Anything about elephants?");
		await page.keyboard.press("Enter");
		await expect(page.getByRole("article").last()).toContainText(
			"Following on from before.",
		);
		await expect(page.getByRole("article").last()).toContainText(
			"The script does not say.",
		);

		// The conversation is kept in this browser.
		// The panel is remembered open on the Reader tab.
		await page.reload();
		await expect(page.getByText("Anything about elephants?")).toBeVisible();
		await page.getByRole("button", { name: "New conversation" }).click();
		await expect(page.getByText("Anything about elephants?")).toHaveCount(0);
		await expect(
			page.getByRole("button", { name: "What does a character want?" }),
		).toBeVisible();
	});

	test("stops at once, and says what went wrong in one sentence with Try again", async ({
		browser,
	}) => {
		const admin = await signInAdmin(browser);
		await connect(admin, "scripted");
		const writer = await signUp(browser, "Stopper");
		const projectId = await createProject(writer, "Stalls");
		await turnOn(writer, projectId);
		const { page } = writer;
		await openScript(page, projectId);
		await writeScene(page);
		await readerButton(page).click();

		await askField(page).fill("Tell me about the key READER-STALL");
		await askField(page).press("Enter");
		const stop = page.getByRole("button", { name: "Stop", exact: true });
		await expect(stop).toBeVisible();
		const answer = page.getByRole("article").last();
		await expect(answer).not.toHaveAccessibleName("Reading");
		const written = await answer.textContent();
		await stop.click();
		await expect(page.getByRole("button", { name: "Send" })).toBeVisible();
		// What was written stays, with what was read under it, and nothing more arrives.
		const stopped = (await answer.textContent()) ?? "";
		expect(stopped.startsWith(written ?? "")).toBe(true);
		await page.waitForTimeout(500);
		expect(await answer.textContent()).toBe(stopped);

		await page.getByRole("button", { name: "New conversation" }).click();
		await askField(page).fill("Where is the key READER-FAIL");
		await askField(page).press("Enter");
		await expect(
			page
				.getByRole("article")
				.getByText(
					"The Reader could not reach the model. Your script is unaffected.",
					{ exact: true },
				),
		).toBeVisible();
		await page.getByRole("button", { name: "Try again" }).click();
		await expect(page.getByRole("article")).toHaveCount(1);

		await page.getByRole("button", { name: "New conversation" }).click();
		await askField(page).fill("Why READER-DECLINE");
		await askField(page).press("Enter");
		await expect(
			page
				.getByRole("article")
				.getByText("The Reader declined to answer that.", { exact: true }),
		).toBeVisible();
		await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(
			0,
		);
	});

	test("on the Desk it works the same, and a script reference opens the Script at the line", async ({
		browser,
	}) => {
		const admin = await signInAdmin(browser);
		await connect(admin, "scripted");
		const writer = await signUp(browser, "Desker");
		const projectId = await createProject(writer, "Boards");
		await turnOn(writer, projectId);
		const { page } = writer;
		await openScript(page, projectId);
		await writeScene(page);
		const [desk] = await boards(writer, projectId);
		await page.goto(`/p/${projectId}/desk/${desk?.id}`);
		await expect(page.getByText("Saved")).toBeVisible();
		await readerButton(page).click();
		const panel = page.getByRole("complementary", { name: "Reader" });
		await panel
			.getByPlaceholder("Ask about your script")
			.fill("Where is the brass key?");
		await panel.getByPlaceholder("Ask about your script").press("Enter");
		const chip = panel
			.getByRole("article")
			.last()
			.getByRole("button", { name: /^Sc\. 1/ })
			.first();
		await chip.click();
		await expect(page).toHaveURL(new RegExp(`/p/${projectId}/script$`));
		await expect(page.locator(".reader-cited")).toHaveCount(1);
	});

	test("a reference to a deleted line says the line is gone", async ({
		browser,
	}) => {
		const admin = await signInAdmin(browser);
		await connect(admin, "scripted");
		const writer = await signUp(browser, "Deleter");
		const projectId = await createProject(writer, "Gone");
		await turnOn(writer, projectId);
		const { page } = writer;
		await openScript(page, projectId);
		await writeScene(page);
		await readerButton(page).click();
		await askField(page).fill("Who says nobody touches it?");
		await askField(page).press("Enter");
		const chip = page
			.getByRole("article")
			.last()
			.getByRole("button", { name: "Sc. 1, MEERA" });
		await expect(chip).toBeVisible();

		// Delete Meera's line of dialogue.
		await scriptEditor(page)
			.getByText("Nobody touches the brass key")
			.click({ clickCount: 3 });
		await page.keyboard.press("Backspace");
		await page.keyboard.press("Backspace");
		await expect(scriptEditor(page)).not.toContainText("Nobody touches");
		await expect(chip).toContainText("line gone");
	});
});
