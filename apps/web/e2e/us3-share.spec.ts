import { expect, type Page, test } from "@playwright/test";
import {
	addMember,
	boards,
	createProject,
	inviteToken,
	openScript,
	type Person,
	saveStatus,
	scriptEditor,
	scriptText,
	signUp,
} from "./helpers";

async function writeOpening(owner: Person, projectId: string) {
	await openScript(owner.page, projectId);
	await scriptEditor(owner.page).click();
	await owner.page.keyboard.type("int. studio - day");
	await owner.page.keyboard.press("Enter");
	await owner.page.keyboard.type("Only the owner has written here.");
	await expect(saveStatus(owner.page)).toHaveText("Saved");
}

async function addNote(page: Page, text: string) {
	const board = page.getByRole("application", { name: "Board" });
	await board.dblclick({ position: { x: 300, y: 250 } });
	await page.keyboard.type(text);
	await board.click({ position: { x: 600, y: 450 } });
}

// Quickstart scenario 3 and User Story 3.
test("an owner invites a viewer by link, who can read the script and the board but change neither", async ({
	browser,
}) => {
	const owner = await signUp(browser, "Owner");
	const projectId = await createProject(owner, "Rushes");
	await writeOpening(owner, projectId);
	const [desk] = await boards(owner, projectId);
	if (!desk) throw new Error("no board");
	await owner.page.goto(`/p/${projectId}/desk/${desk.id}`);
	await addNote(owner.page, "A note from the owner");
	await expect(owner.page.getByText("Saved")).toBeVisible();

	// The owner makes a viewer link from the Share button (the members dialog).
	await owner.page.getByRole("button", { name: "Share" }).click();
	await owner.page.getByRole("button", { name: "Invite people" }).click();
	await owner.page.getByLabel("Role", { exact: true }).selectOption("viewer");
	await owner.page.getByRole("button", { name: "Create link" }).click();
	const link = await owner.page.getByLabel("Invitation link").inputValue();

	const viewer = await signUp(browser, "Producer");
	await viewer.page.goto(link);
	await expect(viewer.page.getByText(/You will join as/)).toContainText(
		viewer.email,
	);
	await viewer.page.getByRole("button", { name: "Accept invitation" }).click();
	await expect(viewer.page).toHaveURL(new RegExp(`/p/${projectId}/script`));
	await expect(viewer.page.getByText("Read only")).toBeVisible();

	// The script is there to read and does not take typing.
	const script = scriptEditor(viewer.page);
	await expect(script).toHaveAttribute("contenteditable", "false");
	await expect
		.poll(() => scriptText(viewer.page))
		.toContain("Only the owner has written here.");
	const before = await scriptText(viewer.page);
	await script.click();
	await viewer.page.keyboard.type("VIEWER WAS HERE");
	await viewer.page.keyboard.press("Enter");
	expect(await scriptText(viewer.page)).toBe(before);
	await expect(
		viewer.page.getByRole("button", { name: /^Element:/ }),
	).toBeDisabled();

	// The board shows the owner's note, without tools, and nothing on it can be changed.
	await viewer.page.getByRole("link", { name: "Desk" }).click();
	const note = viewer.page.getByLabel("Note");
	await expect(note).toHaveValue("A note from the owner");
	await expect(
		viewer.page.getByRole("toolbar", { name: "Board tools" }),
	).toHaveCount(0);
	await expect(note).toHaveAttribute("readonly", "");
	const board = viewer.page.getByRole("application", { name: "Board" });
	await board.dblclick({ position: { x: 500, y: 400 } });
	await viewer.page.keyboard.type("viewer note");
	await expect(viewer.page.getByLabel("Note")).toHaveCount(1);
	const box = await note.boundingBox();
	if (!box) throw new Error("note not shown");
	await viewer.page.mouse.move(box.x + 20, box.y + 10);
	await viewer.page.mouse.down();
	await viewer.page.mouse.move(box.x + 220, box.y + 160, { steps: 5 });
	await viewer.page.mouse.up();
	expect(await note.boundingBox()).toEqual(box);

	// The owner's copy is unchanged.
	await owner.page.goto(`/p/${projectId}/script`);
	await expect(saveStatus(owner.page)).toHaveText("Saved");
	expect(await scriptText(owner.page)).toBe(before);
	await owner.page.goto(`/p/${projectId}/desk/${desk.id}`);
	await expect(owner.page.getByLabel("Note")).toHaveCount(1);

	// Someone who is not a member gets the same page as for an address that does not exist.
	const outsider = await signUp(browser, "Outsider");
	for (const path of [
		`/p/${projectId}/script`,
		`/p/${projectId}/desk/${desk.id}`,
	]) {
		await outsider.page.goto(path);
		await expect(
			outsider.page.getByRole("heading", { name: "Not found" }),
		).toBeVisible();
		await expect(outsider.page.getByText("Rushes")).toHaveCount(0);
		await expect(outsider.page.getByText("Only the owner")).toHaveCount(0);
	}
});

test("an editor can write; once removed, their open script closes within seconds", async ({
	browser,
}) => {
	const owner = await signUp(browser, "Showrunner");
	const projectId = await createProject(owner, "Room");
	const editor = await signUp(browser, "Cowriter");
	await addMember(owner, projectId, editor, "editor");

	await openScript(editor.page, projectId);
	await scriptEditor(editor.page).click();
	await editor.page.keyboard.type("Written by the co-writer.");
	await expect(saveStatus(editor.page)).toHaveText("Saved");

	await openScript(owner.page, projectId);
	await expect
		.poll(() => scriptText(owner.page))
		.toContain("Written by the co-writer.");

	await owner.page.getByRole("button", { name: "Share" }).click();
	await owner.page.getByRole("button", { name: "Remove Cowriter" }).click();
	const removedAt = Date.now();
	await owner.page.getByRole("button", { name: "Remove", exact: true }).click();

	await expect(
		editor.page.getByRole("heading", { name: "Not found" }),
	).toBeVisible({ timeout: 5_000 });
	expect(Date.now() - removedAt).toBeLessThan(5_000);
	await expect(scriptEditor(editor.page)).toHaveCount(0);
});

test("the only owner cannot leave the project", async ({ browser }) => {
	const owner = await signUp(browser, "Solo");
	const projectId = await createProject(owner, "Alone");
	await openScript(owner.page, projectId);
	await owner.page.getByRole("button", { name: "Share" }).click();
	await owner.page.getByRole("button", { name: "Leave project" }).click();
	await owner.page.getByRole("button", { name: "Leave", exact: true }).click();
	await expect(owner.page.getByRole("dialog").getByRole("alert")).toBeVisible();
	await expect(owner.page).toHaveURL(new RegExp(`/p/${projectId}`));
});

// Spec edge case: an invitation opened by someone signed in as a different person.
test("an invitation shows which account will join, and one meant for another email cannot be accepted", async ({
	browser,
}) => {
	const owner = await signUp(browser, "Inviter");
	const projectId = await createProject(owner, "Addressed");
	const intended = await signUp(browser, "Intended");
	const other = await signUp(browser, "Other");
	const token = await inviteToken(owner, projectId, "editor", intended.email);

	await other.page.goto(`/invite/${token}`);
	await expect(other.page.getByText(/You will join as/)).toContainText(
		`Other (${other.email})`,
	);
	await expect(
		other.page.getByText(`This invitation is for ${intended.email}.`),
	).toBeVisible();
	await expect(
		other.page.getByRole("button", { name: "Accept invitation" }),
	).toBeDisabled();

	await intended.page.goto(`/invite/${token}`);
	await expect(intended.page.getByText(/You will join as/)).toContainText(
		intended.email,
	);
	await intended.page
		.getByRole("button", { name: "Accept invitation" })
		.click();
	await expect(intended.page).toHaveURL(new RegExp(`/p/${projectId}/script`));
});
