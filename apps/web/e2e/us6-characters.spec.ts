import { expect, type Page, test } from "@playwright/test";
import { dropFiles, pngFile } from "./files";
import {
	addMember,
	boards,
	createProject,
	openScript,
	saveStatus,
	scriptEditor,
	scriptLines,
	send,
	signUp,
} from "./helpers";

function board(page: Page) {
	return page.getByRole("application", { name: "Board" });
}

async function frameBox(page: Page) {
	const box = await page.getByTestId("character-frame").boundingBox();
	if (!box) throw new Error("frame not on screen");
	return box;
}

// Makes a character frame for `name` in the middle of the board, with a note and an image in it.
async function makeCharacter(page: Page, name: string) {
	await page.getByRole("button", { name: "Character", exact: true }).click();
	await page.getByRole("dialog").getByLabel("Name").fill(name);
	await page.getByRole("button", { name: "Create" }).click();
	await expect(page.getByTestId("character-frame")).toContainText(name);
	// Let the zoom to the new frame finish before measuring it.
	await page.waitForTimeout(400);
	const frame = await frameBox(page);
	const surface = await board(page).boundingBox();
	if (!surface) throw new Error("board not on screen");
	await page.mouse.dblclick(
		frame.x + frame.width * 0.3,
		frame.y + frame.height * 0.4,
	);
	await page.keyboard.type("Wants to leave the village before the rains.");
	await page.mouse.click(surface.x + 10, surface.y + surface.height - 60);
	await dropFiles(page, board(page), [pngFile("arjun-face.png", 120, 120)], {
		x: frame.x - surface.x + frame.width * 0.55,
		y: frame.y - surface.y + frame.height * 0.3,
	});
	await expect(
		page.getByRole("button", { name: "View arjun-face.png full size" }),
	).toBeVisible();
	await expect(page.getByText("Saved")).toBeVisible();
}

function margin(page: Page) {
	return page.getByRole("complementary", { name: "Margin" });
}

// Quickstart scenario 6 and User Story 6.
test("a character made on the Desk completes in the script, shows in the margin, and leads back", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Novelist");
	const projectId = await createProject(writer, "Village");
	const [desk] = await boards(writer, projectId);
	if (!desk) throw new Error("no board");
	const { page } = writer;
	await page.goto(`/p/${projectId}/desk/${desk.id}`);
	await expect(page.getByText("Saved")).toBeVisible();
	await makeCharacter(page, "Arjun");

	// In the script ARJUN is offered before he has ever spoken.
	await page.getByRole("link", { name: "Script" }).click();
	await expect(saveStatus(page)).toHaveText("Saved");
	await scriptEditor(page).click();
	const keys = page.keyboard;
	await keys.type("ext. village well - dawn");
	await keys.press("Enter");
	await keys.type("Mist.");
	await keys.press("Enter");
	await keys.press("Tab");
	await keys.type("AR");
	await expect(
		page.getByRole("listbox", { name: "Characters" }).getByRole("option", {
			name: "ARJUN",
		}),
	).toBeVisible();
	await keys.press("Enter");
	await keys.press("Enter");
	await keys.type("Is the water still high?");
	await keys.press("Enter");
	await keys.press("Tab");
	await keys.type("meera");
	await keys.press("Enter");
	await keys.type("Higher than last year.");

	// The margin lists both speakers: Arjun with his note and picture, Meera with a way to make her.
	await page.getByRole("button", { name: "Margin" }).click();
	const arjun = margin(page).getByRole("region", { name: "ARJUN" });
	await expect(arjun.getByText("Wants to leave the village")).toBeVisible();
	await expect(
		arjun.getByRole("img", { name: "arjun-face.png" }),
	).toBeVisible();
	const meera = margin(page).getByRole("region", { name: "MEERA" });
	await expect(meera.getByText("Not a character yet.")).toBeVisible();
	await meera.getByRole("button", { name: "Create character" }).click();
	await expect(meera.getByText("Not a character yet.")).toHaveCount(0);
	await expect(
		meera.getByRole("link", { name: "Open MEERA on the Desk" }),
	).toBeVisible();

	// The cue itself says how to follow it, and Mod-click goes to his frame.
	const cue = scriptEditor(page).locator("p.cue-link", { hasText: "ARJUN" });
	await expect(cue).toHaveAttribute(
		"title",
		/click or .+Enter to open ARJUN on the Desk/,
	);
	await cue.click({ modifiers: ["ControlOrMeta"] });
	await expect(page).toHaveURL(new RegExp(`/p/${projectId}/desk/${desk.id}`));
	await expect(page.getByTestId("character-frame").first()).toBeInViewport();

	// From the keyboard: cursor in the cue, Mod-Enter.
	await page.getByRole("link", { name: "Script" }).click();
	await expect(saveStatus(page)).toHaveText("Saved");
	await scriptEditor(page).locator("p.cue-link", { hasText: "ARJUN" }).click();
	await keys.press("ControlOrMeta+Enter");
	await expect(page).toHaveURL(new RegExp(`/p/${projectId}/desk/${desk.id}`));

	// And from the margin link.
	await page.getByRole("link", { name: "Script" }).click();
	await margin(page)
		.getByRole("link", { name: "Open ARJUN on the Desk" })
		.click();
	await expect(page).toHaveURL(new RegExp(`/p/${projectId}/desk/${desk.id}`));
	await expect(
		page.getByTestId("character-frame").filter({ hasText: "Arjun" }),
	).toBeInViewport();
});

test("renaming a character offers to update the script; deleting one leaves the script alone", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Renamer");
	const projectId = await createProject(writer, "Names");
	const [desk] = await boards(writer, projectId);
	if (!desk) throw new Error("no board");
	const { page } = writer;
	await page.goto(`/p/${projectId}/desk/${desk.id}`);
	await expect(page.getByText("Saved")).toBeVisible();
	await makeCharacter(page, "Arjun");

	await page.getByRole("link", { name: "Script" }).click();
	await expect(saveStatus(page)).toHaveText("Saved");
	await scriptEditor(page).click();
	const keys = page.keyboard;
	await keys.type("int. hut - night");
	await keys.press("Enter");
	await keys.press("Tab");
	await keys.type("ARJUN (V.O.)");
	await keys.press("Enter");
	await keys.type("Arjun says his own name: Arjun.");
	await expect(saveStatus(page)).toHaveText("Saved");

	await page.getByRole("link", { name: "Desk" }).click();
	await page.getByRole("button", { name: "Rename Arjun" }).click();
	await page.getByRole("dialog").getByLabel("Name").fill("Arun");
	await page.getByRole("button", { name: "Rename", exact: true }).click();
	await expect(page.getByRole("dialog")).toContainText(
		"Update the script too?",
	);
	// The change happens in the background, outside the Page's own history.
	await expect(page.getByRole("dialog")).toContainText(
		"Undo in the script cannot reverse this.",
	);
	await page.getByRole("button", { name: "Update the script" }).click();
	await expect(
		page.getByText("Updated 1 cue in the script.").first(),
	).toBeVisible();

	await page.getByRole("link", { name: "Script" }).click();
	await expect(saveStatus(page)).toHaveText("Saved");
	await expect
		.poll(() => scriptLines(page))
		.toEqual([
			"scene_heading:int. hut - night",
			"character:ARUN (V.O.)",
			"dialogue:Arjun says his own name: Arjun.",
		]);

	// Deleting the character changes no script text; the cue stops linking anywhere.
	await page.getByRole("link", { name: "Desk" }).click();
	await page.getByRole("button", { name: "Delete Arun" }).click();
	await page.getByRole("button", { name: "Delete character" }).click();
	await expect(page.getByTestId("character-frame")).toHaveCount(0);
	// Undo on the board does not bring back a frame for a character that is gone.
	await board(page).click({ position: { x: 20, y: 20 } });
	await keys.press("ControlOrMeta+z");
	await expect(page.getByTestId("character-frame")).toHaveCount(0);
	await expect(page.getByText("Deleted character")).toHaveCount(0);

	await page.getByRole("link", { name: "Script" }).click();
	await expect(saveStatus(page)).toHaveText("Saved");
	expect(await scriptLines(page)).toEqual([
		"scene_heading:int. hut - night",
		"character:ARUN (V.O.)",
		"dialogue:Arjun says his own name: Arjun.",
	]);
	await expect(scriptEditor(page).locator("p.cue-link")).toHaveCount(0);
});

test("with the Page and margin boards open, a deleted project is announced once", async ({
	browser,
}) => {
	const owner = await signUp(browser, "Owner");
	const projectId = await createProject(owner, "Short lived");
	const [desk] = await boards(owner, projectId);
	if (!desk) throw new Error("no board");
	const coOwner = await signUp(browser, "CoOwner");
	await addMember(owner, projectId, coOwner, "editor");
	const me = await (await send(coOwner.context, "GET", "/api/me")).json();
	expect(
		(
			await send(
				owner.context,
				"PATCH",
				`/api/projects/${projectId}/members/${me.user.id}`,
				{ role: "owner" },
			)
		).status(),
	).toBe(200);

	// A character on a board, speaking in the script, so the margin has that board open.
	const { page } = owner;
	await page.goto(`/p/${projectId}/desk/${desk.id}`);
	await expect(page.getByText("Saved")).toBeVisible();
	await makeCharacter(page, "Arjun");
	await openScript(page, projectId);
	await scriptEditor(page).click();
	await page.keyboard.type("int. room - day");
	await page.keyboard.press("Enter");
	await page.keyboard.press("Tab");
	await page.keyboard.type("arjun");
	await page.keyboard.press("Enter");
	await page.keyboard.type("Goodbye.");
	await page.getByRole("button", { name: "Margin" }).click();
	await expect(
		margin(page).getByText("Wants to leave the village"),
	).toBeVisible();

	const deleted = await send(
		coOwner.context,
		"DELETE",
		`/api/projects/${projectId}`,
		{
			confirmName: "Short lived",
		},
	);
	expect(deleted.status()).toBe(204);

	const notices = page
		.getByRole("region", { name: /Notifications/ })
		.getByRole("listitem")
		.filter({ hasText: "Short lived was deleted." });
	await expect(notices).toHaveCount(1);
	await page.waitForTimeout(1000);
	await expect(notices).toHaveCount(1);
	await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
});
