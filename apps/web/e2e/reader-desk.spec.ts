import { readFile } from "node:fs/promises";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { dropFiles, pngFile } from "./files";
import {
	boards,
	createProject,
	type Person,
	saveStatus,
	send,
	signInAdmin,
	signUp,
} from "./helpers";

// The Reader with characters, on the Desk, and coverage, against the scripted stand-in model
// (apps/server/src/reader/model/scripted.ts). Each flow is driven from the keyboard: controls
// are reached with focus and worked with keys, never clicked.

async function connect(admin: Person) {
	const response = await send(admin.context, "PUT", "/api/admin/reader", {
		kind: "scripted",
		model: "scripted",
		transcriptionModel: "scripted",
	});
	expect(response.status(), await response.text()).toBe(200);
}

// A script well over a page, in which Meera speaks.
function fountain(): string {
	const scenes = [];
	for (let n = 0; n < 8; n++) {
		scenes.push(
			[
				`INT. KITCHEN ${n + 1} - NIGHT`,
				"",
				"Rain on the tin roof. Meera checks the drawer. The brass key lies under the spoons.",
				"",
				"MEERA",
				"Nobody touches the brass key until Ravi comes home.",
				"",
				"RAVI",
				"And if I never come home?",
				"",
			].join("\n"),
		);
	}
	return scenes.join("\n");
}

async function setUp(browser: Parameters<typeof signUp>[0], name: string) {
	const admin = await signInAdmin(browser);
	await connect(admin);
	const writer = await signUp(browser, "Writer");
	const projectId = await createProject(writer, name);
	const on = await send(
		writer.context,
		"PUT",
		`/api/projects/${projectId}/reader`,
		{ enabled: true },
	);
	expect(on.status()).toBe(200);
	const [desk] = await boards(writer, projectId);
	if (!desk) throw new Error("no board");
	return { writer, page: writer.page, projectId, boardId: desk.id };
}

async function importScript(page: Page, projectId: string) {
	await page.goto(`/p/${projectId}/script`);
	await expect(saveStatus(page)).toHaveText("Saved");
	await page.getByRole("button", { name: "Export", exact: true }).click();
	const choosing = page.waitForEvent("filechooser");
	await page.getByRole("menuitem", { name: "Import Fountain…" }).click();
	await (await choosing).setFiles({
		name: "monsoon.fountain",
		mimeType: "text/plain",
		buffer: Buffer.from(fountain()),
	});
	await page.getByRole("button", { name: "Replace script" }).click();
	await expect(saveStatus(page)).toHaveText("Saved");
}

function board(page: Page) {
	return page.getByRole("application", { name: "Board" });
}

async function press(control: Locator, key = "Enter") {
	await control.focus();
	await control.press(key);
}

async function makeCharacter(page: Page, name: string, note?: string) {
	await page.keyboard.press("c");
	await page.getByRole("dialog").getByLabel("Name").fill(name);
	await page.keyboard.press("Enter");
	const frame = page.getByTestId("character-frame").filter({ hasText: name });
	await expect(frame).toBeVisible();
	await page.waitForTimeout(400);
	if (!note) return frame;
	const box = await frame.boundingBox();
	if (!box) throw new Error("frame not on screen");
	await page.mouse.dblclick(box.x + 40, box.y + box.height - 60);
	await page.keyboard.type(note);
	await page.keyboard.press("Escape");
	await expect(page.getByText("Saved")).toBeVisible();
	return frame;
}

function readerPanel(page: Page) {
	return page.getByRole("complementary", { name: "Reader" });
}

test("interviews a character from their frame and keeps an answer in it", async ({
	browser,
}) => {
	const { page, projectId, boardId } = await setUp(browser, "Interviewed");
	await importScript(page, projectId);
	await page.goto(`/p/${projectId}/desk/${boardId}`);
	await expect(page.getByText("Saved")).toBeVisible();
	const frame = await makeCharacter(
		page,
		"Meera",
		"Note: she hid the brass key to keep Ravi home.",
	);

	await press(page.getByRole("button", { name: "Interview Meera" }));
	const panel = readerPanel(page);
	await expect(panel.getByRole("heading", { name: "Meera" })).toBeVisible();
	const field = panel.getByPlaceholder("Ask Meera a question");
	await expect(field).toBeFocused();
	await page.keyboard.type("Why did you hide the key?");
	await page.keyboard.press("Enter");
	await expect(panel.getByText("From 1 note and 8 lines")).toBeVisible();
	const answer = panel.getByRole("article", { name: "Meera's answer" });
	await expect(answer).toContainText("MEERA");
	await expect(answer).toContainText(
		"I am Meera. My notes say: Note in Meera's frame: Note: she hid the brass key",
	);

	// From the field, back to the answer's one action.
	await field.focus();
	await page.keyboard.press("Shift+Tab");
	const keep = panel.getByRole("button", { name: "Keep as a note" });
	await expect(keep).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(
		panel.getByRole("button", { name: "Kept as a note" }),
	).toBeFocused();

	const kept = frame
		.page()
		.getByRole("img", { name: "Kept from an interview" });
	await expect(kept).toBeVisible();
	const frameBox = await frame.boundingBox();
	const keptBox = await kept.boundingBox();
	if (!frameBox || !keptBox) throw new Error("not on screen");
	expect(keptBox.x).toBeGreaterThan(frameBox.x);
	expect(keptBox.y).toBeGreaterThan(frameBox.y);
	expect(keptBox.x).toBeLessThan(frameBox.x + frameBox.width);
	expect(keptBox.y).toBeLessThan(frameBox.y + frameBox.height);

	// Back to the ordinary Reader.
	await press(panel.getByRole("button", { name: "Back to the Reader" }));
	await expect(panel.getByPlaceholder("Ask about your script")).toBeFocused();
});

test("tells the writer there is nothing to build a character from yet", async ({
	browser,
}) => {
	const { page, projectId, boardId } = await setUp(browser, "Empty");
	await page.goto(`/p/${projectId}/desk/${boardId}`);
	await expect(page.getByText("Saved")).toBeVisible();
	await makeCharacter(page, "Ghost");
	await press(page.getByRole("button", { name: "Interview Ghost" }));
	const panel = readerPanel(page);
	await expect(panel.getByPlaceholder("Ask Ghost a question")).toBeFocused();
	await page.keyboard.type("Who are you?");
	await page.keyboard.press("Enter");
	await expect(
		panel
			.getByRole("article", { name: "Ghost's answer" })
			.getByText(
				"There is nothing to build Ghost from yet: no notes in their frame and no lines.",
			),
	).toBeVisible();
	await expect(panel.getByPlaceholder("Ask Ghost a question")).toHaveCount(0);
});

test("describes an image, shows the description, and the Reader answers from it", async ({
	browser,
}) => {
	const { page, projectId, boardId } = await setUp(browser, "Described");
	await page.goto(`/p/${projectId}/desk/${boardId}`);
	await expect(page.getByText("Saved")).toBeVisible();
	await dropFiles(page, board(page), [pngFile("lighthouse.png")], {
		x: 300,
		y: 200,
	});
	const image = page.locator(".react-flow__node-image");
	await expect(image).toBeVisible();
	await expect(page.getByText("Saved")).toBeVisible();

	// Select the image from the keyboard, then its Describe action.
	await press(image);
	await press(page.getByRole("button", { name: "Describe", exact: true }));
	await expect(
		page.getByRole("button", { name: "Describe again" }),
	).toBeVisible();
	await expect(
		image.getByRole("img", { name: /^A picture \(image\/png/ }),
	).toBeVisible();

	await press(page.getByRole("radio", { name: "Document" }), "Space");
	const description = page.getByRole("textbox", { name: "Description" });
	await expect(description).toHaveValue(
		/^A picture \(image\/png, \d+ bytes\)\.$/,
	);
	await expect(
		page.getByRole("img", { name: "Described by the Reader" }),
	).toBeVisible();

	// Asked about it through the panel on the Desk, the Reader points to the image.
	await page.keyboard.press("ControlOrMeta+j");
	const panel = readerPanel(page);
	await expect(panel.getByPlaceholder("Ask about your script")).toBeFocused();
	await page.keyboard.type("Which picture is on the board?");
	await page.keyboard.press("Enter");
	await expect(
		panel.getByRole("button", { name: /^A picture \(image\/png/ }),
	).toBeVisible();

	// The writer's edit is theirs: the glasses go.
	await description.focus();
	await page.keyboard.press("ControlOrMeta+a");
	await page.keyboard.type("The lighthouse at Kovalam.");
	await expect(
		page.getByRole("img", { name: "Described by the Reader" }),
	).toHaveCount(0);
	await expect(page.getByText("Saved")).toBeVisible();
});

test("describes a whole board one image at a time, stops when asked, and stops at a failure", async ({
	browser,
}) => {
	const { page, projectId, boardId } = await setUp(browser, "Many images");
	await page.goto(`/p/${projectId}/desk/${boardId}`);
	await expect(page.getByText("Saved")).toBeVisible();
	await dropFiles(
		page,
		board(page),
		[pngFile("one.png"), pngFile("two.png"), pngFile("three.png")],
		{ x: 200, y: 150 },
	);
	await expect(page.locator(".react-flow__node-image")).toHaveCount(3);
	await expect(page.getByText("Saved")).toBeVisible();

	// Each description takes a moment, long enough to press Stop. Stop cancels the image being
	// described, so it never reaches the server and the board is left as it was.
	await page.route("**/reader/describe", async (route) => {
		await new Promise((resolve) => setTimeout(resolve, 800));
		await route.continue().catch(() => {});
	});
	await press(page.getByRole("button", { name: "Board options" }));
	await expect(
		page.getByRole("menuitem", { name: "Describe all images" }),
	).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(page.getByText("Describing 1 of 3")).toBeVisible();
	await press(page.getByRole("button", { name: "Stop describing" }));
	await expect(
		page.getByText("Stopped after describing 0 of 3."),
	).toBeVisible();
	await page.waitForTimeout(1500);
	await expect(page.getByRole("img", { name: /^A picture/ })).toHaveCount(0);
	await page.unroute("**/reader/describe");

	// An image the model cannot read stops the rest, with the reason and the count.
	await dropFiles(page, board(page), [pngFile("READER-FAIL.png")], {
		x: 600,
		y: 500,
	});
	await expect(page.locator(".react-flow__node-image")).toHaveCount(4);
	await expect(page.getByText("Saved")).toBeVisible();
	await press(page.getByRole("button", { name: "Board options" }));
	await page.keyboard.press("Enter");
	await expect(
		page.getByText(
			/^The Reader could not reach the model\. Your script is unaffected\. Described \d of 4\.$/,
		),
	).toBeVisible();
});

test("writes coverage, downloads it as Markdown, and pins it to a board", async ({
	browser,
}) => {
	const { page, projectId, boardId } = await setUp(browser, "Covered");

	// Too short to cover.
	await page.goto(`/p/${projectId}/script`);
	await expect(saveStatus(page)).toHaveText("Saved");
	await press(page.getByRole("button", { name: "Export", exact: true }));
	await press(page.getByRole("menuitem", { name: "Coverage" }));
	const dialog = page.getByRole("dialog", { name: "Coverage" });
	await expect(dialog).toContainText(
		"The script is under a page long, so there is not enough to cover yet.",
	);
	await page.keyboard.press("Escape");

	await importScript(page, projectId);
	await press(page.getByRole("button", { name: "Export", exact: true }));
	await press(page.getByRole("menuitem", { name: "Coverage" }));
	const sheet = dialog.getByRole("article", { name: "Coverage report" });
	await expect(sheet.getByText("COVERED")).toBeVisible();
	await expect(sheet.getByRole("heading", { level: 4 })).toHaveText([
		"Logline",
		"Synopsis",
		"What works",
		"What needs work",
		"Questions",
	]);
	await expect(
		sheet.getByRole("button", { name: /^Sc\. 1/ }).first(),
	).toBeVisible();
	await expect(dialog.getByText(/^Read the script, \d+ pages$/)).toBeVisible();

	// Download as Markdown.
	const download = dialog.getByRole("button", { name: "Download" });
	await expect(download).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(page.getByRole("menuitem", { name: "PDF" })).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await expect(page.getByRole("menuitem", { name: "Markdown" })).toBeFocused();
	const downloading = page.waitForEvent("download");
	await page.keyboard.press("Enter");
	const file = await downloading;
	expect(file.suggestedFilename()).toBe("Covered coverage.md");
	const markdown = await readFile(await file.path(), "utf8");
	expect(markdown.split("\n").filter((line) => line.startsWith("#"))).toEqual([
		"# COVERED",
		"## Logline",
		"## Synopsis",
		"## What works",
		"## What needs work",
		"## Questions",
	]);

	// Pin to a board.
	await press(dialog.getByRole("button", { name: "Pin to a board" }));
	await expect(page.getByRole("menuitem", { name: "Desk" })).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(dialog.getByText("Pinned to Desk.")).toBeVisible();
	await expect(
		dialog.getByRole("button", { name: "Pin to a board" }),
	).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(dialog).toHaveCount(0);

	await page.goto(`/p/${projectId}/desk/${boardId}`);
	await expect(
		page.getByRole("img", { name: "Coverage by the Reader" }),
	).toBeVisible();
	await expect(page.getByText(/COVERED: COVERAGE/)).toBeVisible();
});
