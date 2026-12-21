import { expect, type Page, test } from "@playwright/test";
import { boards, createProject, signIn, signUp } from "./helpers";

function board(page: Page) {
	return page.getByRole("application", { name: "Board" });
}

async function openBoard(page: Page, projectId: string, boardId: string) {
	await page.goto(`/p/${projectId}/desk/${boardId}`);
	await expect(board(page)).toBeVisible();
	await expect(page.getByText("Saved")).toBeVisible();
}

async function addNote(page: Page, x: number, y: number, text: string) {
	await board(page).dblclick({ position: { x, y } });
	await page.keyboard.type(text);
	await board(page).click({ position: { x: 900, y: 450 } });
}

// Pans the view a long way down and right with the wheel.
async function panFar(page: Page) {
	const box = await board(page).boundingBox();
	if (!box) throw new Error("not on screen");
	await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
	for (let i = 0; i < 4; i++) await page.mouse.wheel(500, 400);
}

// Every item on the board lies inside the board's area.
async function expectAllInView(page: Page) {
	const shown = await board(page).boundingBox();
	if (!shown) throw new Error("not on screen");
	const nodes = await page.locator(".react-flow__node").all();
	expect(nodes.length).toBeGreaterThan(1);
	for (const node of nodes) {
		const box = await node.boundingBox();
		if (!box) throw new Error("an item is not on screen");
		expect(box.x).toBeGreaterThanOrEqual(shown.x);
		expect(box.y).toBeGreaterThanOrEqual(shown.y);
		expect(box.x + box.width).toBeLessThanOrEqual(shown.x + shown.width);
		expect(box.y + box.height).toBeLessThanOrEqual(shown.y + shown.height);
	}
}

async function setUp(name: string, browser: Parameters<typeof signUp>[0]) {
	const writer = await signUp(browser, name);
	const projectId = await createProject(writer, "Fitting");
	const [desk] = await boards(writer, projectId);
	if (!desk) throw new Error("no board");
	return { writer, projectId, boardId: desk.id };
}

test("a board reopened before the server's copy arrives fits what the server has, not the local part", async ({
	browser,
}) => {
	const { writer, projectId, boardId } = await setUp("Refit", browser);
	const { page } = writer;
	await openBoard(page, projectId, boardId);
	await addNote(page, 300, 200, "Near");
	await expect(page.getByText("Saved")).toBeVisible();
	await page.goto("/");

	// Meanwhile, somewhere else, a note goes a long way off. This browser's copy does not have it.
	const elsewhere = await signIn(browser, "Refit", writer.email);
	await openBoard(elsewhere.page, projectId, boardId);
	await panFar(elsewhere.page);
	await addNote(elsewhere.page, 300, 200, "Far");
	await expect(elsewhere.page.getByText("Saved")).toBeVisible();
	await elsewhere.context.close();

	// The server answers slowly, so the local copy shows first.
	await page.routeWebSocket(/\/collab/, (socket) => {
		const server = socket.connectToServer();
		server.onMessage((message) => {
			setTimeout(() => socket.send(message), 1500);
		});
		socket.onMessage((message) => server.send(message));
	});
	await openBoard(page, projectId, boardId);
	await expect(page.getByLabel("Note")).toHaveCount(2);
	await page.waitForTimeout(400);
	await expectAllInView(page);
});

test("Fit everything in view, pressed right after a new character frame, shows the whole board", async ({
	browser,
}) => {
	const { writer, projectId, boardId } = await setUp("Fitter", browser);
	const { page } = writer;
	await openBoard(page, projectId, boardId);
	await addNote(page, 300, 200, "Here");
	await panFar(page);
	await addNote(page, 300, 200, "There");
	await page.getByRole("button", { name: "Character", exact: true }).click();
	await page.getByRole("dialog").getByLabel("Name").fill("Meera");
	await page.getByRole("button", { name: "Create" }).click();
	await expect(page.getByTestId("character-frame")).toContainText("Meera");
	await page.getByRole("button", { name: "Fit everything in view" }).click();
	await page.waitForTimeout(500);
	await expectAllInView(page);

	// Opened on the frame, the far notes have never been drawn; Fit still includes them.
	const frameId = await page
		.locator(".react-flow__node-character")
		.getAttribute("data-id");
	await page.goto(`/p/${projectId}/desk/${boardId}?focus=${frameId}`);
	await expect(page.getByTestId("character-frame")).toBeVisible();
	await page.waitForTimeout(400);
	await page.getByRole("button", { name: "Fit everything in view" }).click();
	await page.waitForTimeout(500);
	await expect(page.getByLabel("Note")).toHaveCount(2);
	await expectAllInView(page);
});

test("the selected item resizes from the keyboard, and the size is kept", async ({
	browser,
}) => {
	const { writer, projectId, boardId } = await setUp("Keys", browser);
	const { page } = writer;
	await openBoard(page, projectId, boardId);
	await addNote(page, 300, 200, "Grow me");
	const node = page.locator(".react-flow__node").first();
	const before = await node.boundingBox();
	if (!before) throw new Error("not on screen");
	await node.focus();
	await page.keyboard.press("Enter");
	await expect(node).toHaveClass(/selected/);
	for (let i = 0; i < 3; i++) await page.keyboard.press("Alt+ArrowRight");
	await page.keyboard.press("Alt+Shift+ArrowRight");
	await expect
		.poll(async () => (await node.boundingBox())?.width ?? 0)
		.toBeCloseTo(before.width + 3 * 8 + 32, 0);
	// The note did not move while it grew.
	expect((await node.boundingBox())?.x).toBeCloseTo(before.x, 0);
	await page.keyboard.press("Alt+ArrowLeft");
	await expect
		.poll(async () => (await node.boundingBox())?.width ?? 0)
		.toBeCloseTo(before.width + 2 * 8 + 32, 0);
	await expect(page.getByText("Saved")).toBeVisible();
	await page.reload();
	await expect(board(page)).toBeVisible();
	const after = await page.locator(".react-flow__node").first().boundingBox();
	const level = await page
		.locator(".react-flow__viewport")
		.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
	expect((after?.width ?? 0) / level).toBeCloseTo(before.width + 2 * 8 + 32, 0);
});

test("a board the writer has already touched does not move when the server's copy arrives", async ({
	browser,
}) => {
	const { writer, projectId, boardId } = await setUp("Steady", browser);
	const { page } = writer;
	await page.routeWebSocket(/\/collab/, (socket) => {
		const server = socket.connectToServer();
		server.onMessage((message) => {
			setTimeout(() => socket.send(message), 1500);
		});
		socket.onMessage((message) => server.send(message));
	});
	await page.goto(`/p/${projectId}/desk/${boardId}`);
	await expect(board(page)).toBeVisible();
	await addNote(page, 300, 200, "Early");
	const note = page.getByLabel("Note");
	const before = await note.boundingBox();
	await expect(page.getByText("Saved")).toBeVisible();
	await page.waitForTimeout(600);
	expect(await note.boundingBox()).toEqual(before);
});
