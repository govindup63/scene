import { expect, type Page, test } from "@playwright/test";
import {
	addMember,
	boards,
	createProject,
	openScript,
	saveStatus,
	scriptEditor,
	scriptText,
	signUp,
} from "./helpers";

function caretLabel(page: Page, name: string) {
	return scriptEditor(page).locator(".collaboration-carets__label", {
		hasText: name,
	});
}

function offlineBanner(page: Page) {
	return page.getByRole("alert").filter({ hasText: "You are offline" });
}

// Quickstart scenario 4 and User Story 4.
test("two writers see each other's text and cursors, and offline work merges on return", async ({
	browser,
}) => {
	const asha = await signUp(browser, "Asha");
	const projectId = await createProject(asha, "Two hands");
	const bina = await signUp(browser, "Bina");
	await addMember(asha, projectId, bina, "editor");

	await openScript(asha.page, projectId);
	await scriptEditor(asha.page).click();
	await asha.page.keyboard.type("int. one - day");
	await asha.page.keyboard.press("Enter");
	await asha.page.keyboard.type("Asha writes the first scene.");

	await openScript(bina.page, projectId);
	await expect
		.poll(() => scriptText(bina.page))
		.toContain("Asha writes the first scene.");
	await expect(caretLabel(bina.page, "Asha")).toBeVisible();

	// Bina starts a second scene while Asha keeps going in the first; each sees the other within
	// about a second.
	await scriptEditor(bina.page).press("ControlOrMeta+End");
	await bina.page.keyboard.press("Enter");
	await bina.page.keyboard.type("ext. two - night");
	await bina.page.keyboard.press("Enter");
	await bina.page.keyboard.type("Bina writes the second.");
	await asha.page.keyboard.type(" Still going.");

	await expect
		.poll(() => scriptText(asha.page), { timeout: 1_500 })
		.toContain("Bina writes the second.");
	await expect
		.poll(() => scriptText(bina.page), { timeout: 1_500 })
		.toContain("Asha writes the first scene. Still going.");
	await expect(caretLabel(asha.page, "Bina")).toBeVisible();
	await expect(caretLabel(bina.page, "Asha")).toBeVisible();

	// Bina loses her connection and keeps writing; so does Asha. Twice, as on a train.
	for (const round of [1, 2]) {
		await bina.context.setOffline(true);
		await expect(offlineBanner(bina.page)).toBeVisible();
		await expect(saveStatus(bina.page)).toContainText("Offline");
		await bina.page.keyboard.type(` Typed on the train ${round}.`);
		await asha.page.keyboard.type(` Typed at home ${round}.`);
		await expect(saveStatus(asha.page)).toHaveText("Saved");
		expect(await scriptText(asha.page)).not.toContain(
			`Typed on the train ${round}.`,
		);

		await bina.context.setOffline(false);
		await expect(offlineBanner(bina.page)).toHaveCount(0);
		await expect(saveStatus(bina.page)).toHaveText("Saved");
		for (const page of [asha.page, bina.page]) {
			await expect
				.poll(() => scriptText(page))
				.toContain(`Typed on the train ${round}.`);
			await expect
				.poll(() => scriptText(page))
				.toContain(`Typed at home ${round}.`);
		}
	}
	expect(await scriptText(asha.page)).toBe(await scriptText(bina.page));
});

test("two editors on one board see a moved card move", async ({ browser }) => {
	const asha = await signUp(browser, "Asha");
	const projectId = await createProject(asha, "Board together");
	const bina = await signUp(browser, "Bina");
	await addMember(asha, projectId, bina, "editor");
	const [desk] = await boards(asha, projectId);
	if (!desk) throw new Error("no board");

	await asha.page.goto(`/p/${projectId}/desk/${desk.id}`);
	const ashaBoard = asha.page.getByRole("application", { name: "Board" });
	await ashaBoard.dblclick({ position: { x: 200, y: 200 } });
	await asha.page.keyboard.type("Move me");
	await ashaBoard.click({ position: { x: 700, y: 500 } });

	await bina.page.goto(`/p/${projectId}/desk/${desk.id}`);
	const binaNote = bina.page.getByLabel("Note");
	await expect(binaNote).toHaveValue("Move me");
	const before = await binaNote.boundingBox();
	if (!before) throw new Error("note not shown");

	const ashaNote = asha.page.locator(".react-flow__node").first();
	const box = await ashaNote.boundingBox();
	if (!box) throw new Error("note not shown");
	await asha.page.mouse.move(box.x + 10, box.y + 5);
	await asha.page.mouse.down();
	await asha.page.mouse.move(box.x + 160, box.y + 125, { steps: 8 });
	await asha.page.mouse.up();

	await expect
		.poll(async () => {
			const after = await binaNote.boundingBox();
			return after ? Math.round(after.x - before.x) : 0;
		})
		.toBeGreaterThan(100);
});
