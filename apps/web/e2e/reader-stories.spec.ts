import { expect, type Locator, type Page, test } from "@playwright/test";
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

// The acceptance scenarios from specs/003-the-reader/spec.md that reader.spec.ts,
// reader-page.spec.ts, and reader-desk.spec.ts do not already walk through, against the scripted
// model (apps/server/src/reader/model/scripted.ts): it notes each line holding PLANTED-PROBLEM,
// stalls on READER-STALL, and fails on READER-FAIL, READER-DECLINE, and READER-REJECT.

async function connect(
	admin: Person,
	settings: Record<string, unknown> = { kind: "scripted", model: "scripted" },
) {
	const response = await send(admin.context, "PUT", "/api/admin/reader", {
		...settings,
	});
	expect(response.status(), await response.text()).toBe(200);
}

async function setSwitch(owner: Person, projectId: string, enabled: boolean) {
	const response = await send(
		owner.context,
		"PUT",
		`/api/projects/${projectId}/reader`,
		{ enabled },
	);
	expect(response.status(), await response.text()).toBe(200);
}

function readerButton(page: Page) {
	return page.getByRole("button", { name: /^Reader(, \d+ open notes?)?$/ });
}

function askField(page: Page) {
	return page.getByPlaceholder("Ask about your script");
}

function marks(page: Page): Locator {
	return scriptEditor(page).locator(".reader-note-mark");
}

function line(page: Page, text: string | RegExp): Locator {
	return scriptEditor(page).locator(":scope > p", { hasText: text });
}

// One scene; Meera's line has a planted problem.
async function writeScene(page: Page) {
	await scriptEditor(page).click();
	const keys = page.keyboard;
	await keys.type("int. kitchen - night");
	await keys.press("Enter");
	await keys.type("Meera opens the drawer. The brass key is gone.");
	await keys.press("Enter");
	await keys.press("Tab");
	await keys.type("MEERA");
	await keys.press("Enter");
	await keys.type("Ravi took the key. PLANTED-PROBLEM");
	await expect(page.locator("footer").getByRole("status")).toHaveText("Saved");
}

async function readScript(page: Page) {
	const notes = page.getByRole("region", { name: "Notes" });
	await notes.getByRole("button", { name: "Read the script" }).click();
	await expect(notes.getByText(/^1 new note\./)).toBeVisible();
	return notes;
}

const NOTE = "This contradicts what came before.";

test.describe("User Story 1: consent and limits", () => {
	test("a member sees nothing of the Reader on the Script when no model is connected", async ({
		browser,
	}) => {
		const admin = await signInAdmin(browser);
		await connect(admin, { kind: null });
		const owner = await signUp(browser, "Owner");
		const projectId = await createProject(owner, "Plain");
		const member = await signUp(browser, "Member");
		await addMember(owner, projectId, member, "editor");
		const { page } = member;
		await page.addInitScript(
			(id) => localStorage.setItem(`scene:page:margin:${id}`, "open"),
			projectId,
		);
		await openScript(page, projectId);
		await writeScene(page);
		await page.keyboard.press("ControlOrMeta+j");
		await page.keyboard.press("ControlOrMeta+Shift+j");
		await page.waitForTimeout(300);

		// No control on screen is the Reader's, and the panel is the margin alone.
		const names = await page
			.getByRole("button")
			.evaluateAll((buttons) =>
				buttons.map(
					(button) =>
						`${button.getAttribute("aria-label") ?? ""} ${button.textContent ?? ""}`,
				),
			);
		expect(names.filter((name) => /reader|pencil/i.test(name))).toEqual([]);
		await expect(page.getByRole("radiogroup", { name: "Panel" })).toHaveCount(
			0,
		);
		await expect(
			page.getByRole("complementary", { name: "Margin" }),
		).toBeVisible();
		// Nothing anywhere on screen is the Reader's: no glasses, no pencil blue, no word.
		const found = await page.evaluate(() => {
			const probe = document.createElement("span");
			probe.style.color = "var(--color-pencil)";
			document.body.append(probe);
			const pencil = getComputedStyle(probe).color;
			probe.remove();
			const hits: string[] = [];
			for (const el of document.body.querySelectorAll("*")) {
				const style = getComputedStyle(el);
				if (el.matches(".lucide-glasses, [class*=reader-], [data-reader-note]"))
					hits.push(`element ${el.className}`);
				if (
					[style.color, style.backgroundColor, style.borderColor].includes(
						pencil,
					) &&
					el.getBoundingClientRect().width > 0
				)
					hits.push(`pencil on ${el.tagName}`);
			}
			if (/\bReader\b/.test(document.body.textContent ?? ""))
				hits.push("the word");
			return hits;
		});
		expect(found).toEqual([]);
	});

	test("turning the Reader off stops an answer being written, and its notes stay readable", async ({
		browser,
	}) => {
		const admin = await signInAdmin(browser);
		await connect(admin);
		const owner = await signUp(browser, "Owner");
		const projectId = await createProject(owner, "Switched off");
		await setSwitch(owner, projectId, true);
		const editor = await signUp(browser, "Editor");
		await addMember(owner, projectId, editor, "editor");
		const { page } = editor;
		await openScript(page, projectId);
		await writeScene(page);
		await readerButton(page).click();
		await readScript(page);
		await expect(marks(page)).toHaveCount(1);

		await askField(page).fill("Where is the key? READER-STALL");
		await askField(page).press("Enter");
		await expect(
			page.getByRole("button", { name: "Stop", exact: true }),
		).toBeVisible();
		await setSwitch(owner, projectId, false);

		// The answer stops, the panel says the Reader is off, and nothing can be asked.
		await expect(
			page.getByText("The owner has not turned the Reader on."),
		).toBeVisible();
		await expect(askField(page)).toHaveCount(0);
		const notes = page.getByRole("region", { name: "Notes" });
		await expect(notes.getByRole("article", { name: NOTE })).toBeVisible();
		await expect(
			notes.getByRole("button", { name: "Read this scene" }),
		).toHaveCount(0);
		await expect(marks(page)).toHaveCount(1);
		const response = await send(
			editor.context,
			"POST",
			`/api/projects/${projectId}/reader/ask`,
			{ messages: [{ role: "user", content: "Anyone there?" }] },
		);
		expect(response.status()).toBe(409);
	});

	test("says the monthly limit is reached in one sentence, and the rest of Scene carries on", async ({
		browser,
	}) => {
		const admin = await signInAdmin(browser);
		await connect(admin);
		const writer = await signUp(browser, "Limited");
		const projectId = await createProject(writer, "Limits");
		await setSwitch(writer, projectId, true);
		const { page } = writer;
		await openScript(page, projectId);
		await writeScene(page);
		try {
			await connect(admin, { kind: "scripted", monthlyTokenLimit: 1 });
			await readerButton(page).click();
			await askField(page).fill("Where is the brass key?");
			await askField(page).press("Enter");
			await expect(
				page
					.getByRole("article")
					.getByText("This instance has reached its limit for the month.", {
						exact: true,
					}),
			).toBeVisible();
			await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(
				0,
			);
			// Writing goes on.
			await line(page, "PLANTED-PROBLEM").click();
			await page.keyboard.press("End");
			await page.keyboard.type(" Still writing.");
			await expect(page.locator("footer").getByRole("status")).toHaveText(
				"Saved",
			);
		} finally {
			await connect(admin, { kind: "scripted", monthlyTokenLimit: null });
		}
	});
});

test.describe("When it goes wrong", () => {
	test("each failure is one sentence: a rejected key, and no connection", async ({
		browser,
	}) => {
		const admin = await signInAdmin(browser);
		await connect(admin);
		const writer = await signUp(browser, "Failing");
		const projectId = await createProject(writer, "Failures");
		await setSwitch(writer, projectId, true);
		const { page, context } = writer;
		await openScript(page, projectId);
		await writeScene(page);
		await readerButton(page).click();
		await readScript(page);

		await askField(page).fill("Who has it? READER-REJECT");
		await askField(page).press("Enter");
		await expect(
			page
				.getByRole("article")
				.getByText(
					"The connection to the model failed. An admin can fix it in settings.",
					{ exact: true },
				),
		).toBeVisible();
		await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(
			0,
		);

		await context.setOffline(true);
		await expect(
			page.getByText(
				"The Reader needs a connection. Your notes are still here.",
				{ exact: true },
			),
		).toBeVisible();
		await expect(askField(page)).toBeDisabled();
		await expect(
			page.getByRole("button", { name: "Read the script" }),
		).toBeDisabled();
		await expect(page.getByRole("article", { name: NOTE })).toBeVisible();
		await context.setOffline(false);
		await expect(askField(page)).toBeEnabled();
	});

	test("says what it could not read when the script is too long for the model", async ({
		browser,
	}) => {
		const admin = await signInAdmin(browser);
		await connect(admin);
		const writer = await signUp(browser, "Long");
		const projectId = await createProject(writer, "Long");
		const { page } = writer;
		await openScript(page, projectId);
		const scenes = Array.from(
			{ length: 80 },
			(_, i) =>
				`INT. ROOM ${i + 1} - NIGHT\n\nMeera crosses the room and opens the drawer, and the brass key is not where she left it the night before.\n`,
		).join("\n");
		await page.getByRole("button", { name: "Export", exact: true }).click();
		const choosing = page.waitForEvent("filechooser");
		await page.getByRole("menuitem", { name: "Import Fountain…" }).click();
		await (await choosing).setFiles({
			name: "long.fountain",
			mimeType: "text/plain",
			buffer: Buffer.from(scenes),
		});
		await page.getByRole("button", { name: "Replace script" }).click();
		await expect(page.locator("footer").getByRole("status")).toHaveText(
			"Saved",
		);
		try {
			await connect(admin, { kind: "scripted", model: "scripted-small" });
			await setSwitch(writer, projectId, true);
			await readerButton(page).click();
			await askField(page).fill("Where is the brass key?");
			await askField(page).press("Enter");
			await expect(
				page
					.getByRole("article")
					.last()
					.getByText(
						/^The Reader could only read scenes \d+ to \d+ of 80 with this model\.$/,
					),
			).toBeVisible();
		} finally {
			await connect(admin);
		}
	});
});

test.describe("User Story 3: notes, for everyone in the project", () => {
	test("a viewer reads the notes and can neither ask, read again, nor resolve", async ({
		browser,
	}) => {
		const admin = await signInAdmin(browser);
		await connect(admin);
		const owner = await signUp(browser, "Owner");
		const projectId = await createProject(owner, "Shared notes");
		await setSwitch(owner, projectId, true);
		const viewer = await signUp(browser, "Viewer");
		await addMember(owner, projectId, viewer, "viewer");
		await openScript(owner.page, projectId);
		await writeScene(owner.page);
		await readerButton(owner.page).click();
		await readScript(owner.page);

		const { page } = viewer;
		await openScript(page, projectId);
		await expect(marks(page)).toHaveCount(1);
		await readerButton(page).click();
		const card = page.getByRole("article", { name: NOTE });
		await expect(card).toContainText("Owner");
		await expect(card.getByRole("button", { name: "Resolve" })).toHaveCount(0);
		await expect(card.getByRole("button", { name: "Dismiss" })).toHaveCount(0);
		await expect(
			page.getByRole("button", { name: "Read this scene" }),
		).toHaveCount(0);
		await expect(askField(page)).toHaveCount(0);
		await expect(
			page.getByText("Only editors and owners can ask the Reader."),
		).toBeVisible();
	});

	test("a dismissed note is not raised again for its unchanged line", async ({
		browser,
	}) => {
		const admin = await signInAdmin(browser);
		await connect(admin);
		const writer = await signUp(browser, "Dismisser");
		const projectId = await createProject(writer, "Dismissed");
		await setSwitch(writer, projectId, true);
		const { page } = writer;
		await openScript(page, projectId);
		await writeScene(page);
		await readerButton(page).click();
		const notes = await readScript(page);
		await notes
			.getByRole("article", { name: NOTE })
			.getByRole("button", { name: "Dismiss" })
			.click();
		await expect(marks(page)).toHaveCount(0);
		await notes.getByRole("button", { name: "Read the script" }).click();
		await expect(notes.getByText(/^No new notes\./)).toBeVisible();
		await expect(marks(page)).toHaveCount(0);
	});

	test("a note stays on its line when the line's element type changes, and after it is edited", async ({
		browser,
	}) => {
		const admin = await signInAdmin(browser);
		await connect(admin);
		const writer = await signUp(browser, "Retyper");
		const projectId = await createProject(writer, "Retyped");
		await setSwitch(writer, projectId, true);
		const { page } = writer;
		await openScript(page, projectId);
		await writeScene(page);
		await readerButton(page).click();
		const notes = await readScript(page);

		await line(page, "PLANTED-PROBLEM").click();
		await page.getByRole("button", { name: "Element: Dialogue" }).click();
		await page.getByRole("menuitem", { name: /^Action/ }).click();
		await expect(line(page, "PLANTED-PROBLEM")).toHaveAttribute(
			"data-element",
			"action",
		);
		await expect(
			line(page, "PLANTED-PROBLEM").locator(".reader-note-mark"),
		).toHaveCount(1);
		const card = notes.getByRole("article", { name: NOTE });
		await expect(card).not.toContainText("The line this was about is gone");

		// Edited afterwards, the line keeps its note.
		await line(page, "PLANTED-PROBLEM").click();
		await page.keyboard.press("End");
		await page.keyboard.type(" Later.");
		await expect(page.locator("footer").getByRole("status")).toHaveText(
			"Saved",
		);
		await expect(line(page, "Later.").locator(".reader-note-mark")).toHaveCount(
			1,
		);
		await expect(card).not.toContainText("The line this was about is gone");
		await page.reload();
		await expect(line(page, "Later.").locator(".reader-note-mark")).toHaveCount(
			1,
		);
	});

	test("in focus mode a mark shows its note where the writer is, with Resolve from the keyboard", async ({
		browser,
	}) => {
		const admin = await signInAdmin(browser);
		await connect(admin);
		const writer = await signUp(browser, "Focused");
		const projectId = await createProject(writer, "Focus notes");
		await setSwitch(writer, projectId, true);
		const { page } = writer;
		await openScript(page, projectId);
		await writeScene(page);
		await readerButton(page).click();
		await readScript(page);
		await line(page, "Meera opens").click();
		await page.keyboard.press("ControlOrMeta+Shift+f");
		await expect(page.getByRole("complementary")).toHaveCount(0);

		await marks(page).focus();
		await page.keyboard.press("Enter");
		const note = page.getByRole("dialog", { name: "Reader note" });
		await expect(note).toContainText(NOTE);
		const resolve = note.getByRole("button", { name: "Resolve" });
		await expect(resolve).toBeFocused();
		const outline = await resolve.evaluate(
			(el) => getComputedStyle(el).outlineStyle,
		);
		expect(outline).not.toBe("none");
		await page.keyboard.press("Escape");
		await expect(note).toHaveCount(0);
		await expect(marks(page)).toBeFocused();
		await page.keyboard.press("Enter");
		await expect(resolve).toBeFocused();
		await page.keyboard.press("Enter");
		await expect(marks(page)).toHaveCount(0);
		await expect(scriptEditor(page)).toBeFocused();
	});

	test("on the Desk, says how many notes are open and leads to them", async ({
		browser,
	}) => {
		const admin = await signInAdmin(browser);
		await connect(admin);
		const writer = await signUp(browser, "Pinboard");
		const projectId = await createProject(writer, "Desk notes");
		await setSwitch(writer, projectId, true);
		const { page } = writer;
		await openScript(page, projectId);
		await writeScene(page);
		await readerButton(page).click();
		await readScript(page);

		const [desk] = await boards(writer, projectId);
		await page.goto(`/p/${projectId}/desk/${desk?.id}`);
		await expect(page.getByText("Saved")).toBeVisible();
		await page.getByRole("button", { name: "Reader", exact: true }).click();
		const panel = page.getByRole("complementary", { name: "Reader" });
		await expect(panel.getByText("1 open note on the script.")).toBeVisible();
		await panel.getByRole("link", { name: "Show notes" }).click();
		await expect(page).toHaveURL(new RegExp(`/p/${projectId}/script$`));
		await expect(page.getByRole("article", { name: NOTE })).toBeVisible();
	});
});

test.describe("Proof on the Reader's own screens", () => {
	test("Tab reaches every control in the Reader panel with a visible outline, and carries on out of it", async ({
		browser,
	}) => {
		const admin = await signInAdmin(browser);
		await connect(admin);
		const writer = await signUp(browser, "Tabber");
		const projectId = await createProject(writer, "Tabbing");
		await setSwitch(writer, projectId, true);
		const { page } = writer;
		await openScript(page, projectId);
		await writeScene(page);
		await page.keyboard.press("ControlOrMeta+j");
		await expect(askField(page)).toBeFocused();
		await page.keyboard.type("Where is the brass key?");
		await page.keyboard.press("Enter");
		await expect(page.getByRole("article").last()).toContainText("It is in");
		await readScript(page);

		const panel = page.getByRole("complementary", { name: "Margin" });
		const controls = await panel.evaluate((root) =>
			[
				...root.querySelectorAll<HTMLElement>(
					"button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled])",
				),
			]
				// The Scene and Reader tabs are one stop, moved between with the arrow keys.
				.filter(
					(el) =>
						el.getBoundingClientRect().width > 0 &&
						!(el instanceof HTMLInputElement && el.type === "radio"),
				)
				.map((el) => el.outerHTML.slice(0, 80)),
		);
		await panel.getByRole("radio", { name: "Reader" }).focus();
		const seen: { html: string; outline: string }[] = [];
		for (let i = 0; i < 60; i++) {
			await page.keyboard.press("Tab");
			const now = await page.evaluate(() => {
				const el = document.activeElement as HTMLElement | null;
				const inPanel = Boolean(el?.closest("aside, [role=complementary]"));
				const style = el ? getComputedStyle(el) : null;
				return {
					inPanel,
					html: el?.outerHTML.slice(0, 80) ?? "",
					outline: style
						? `${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`
						: "",
				};
			});
			if (!now.inPanel) break;
			seen.push(now);
		}
		// Focus left the panel: nothing traps it.
		expect(seen.length).toBeLessThan(60);
		for (const control of controls)
			expect(
				seen.map((entry) => entry.html),
				`reached ${control}`,
			).toContain(control);
		for (const entry of seen)
			expect(entry.outline, entry.html).toMatch(/^solid 2px /);
	});

	test("with reduced motion, nothing the Reader shows moves and nothing is left invisible", async ({
		browser,
	}) => {
		const admin = await signInAdmin(browser);
		await connect(admin);
		const writer = await signUp(browser, "Still");
		const projectId = await createProject(writer, "Still");
		await setSwitch(writer, projectId, true);
		const { page } = writer;
		await page.emulateMedia({ reducedMotion: "reduce" });
		await openScript(page, projectId);
		await writeScene(page);
		const moving = () =>
			page.evaluate(() =>
				document
					.getAnimations()
					.filter((animation) => {
						const timing = animation.effect?.getComputedTiming();
						return (
							animation.playState === "running" &&
							Number(timing?.duration ?? 0) > 0
						);
					})
					.map((animation) => {
						const target = (animation.effect as KeyframeEffect | null)
							?.target as Element | null;
						return `${(animation as CSSAnimation).animationName ?? "transition"} on ${target?.className ?? ""}`;
					}),
			);

		await readerButton(page).click();
		expect(await moving()).toEqual([]);
		await askField(page).fill("Where is the brass key? READER-STALL");
		await askField(page).press("Enter");
		await expect(
			page.getByRole("button", { name: "Stop", exact: true }),
		).toBeVisible();
		expect(await moving()).toEqual([]);
		await page.getByRole("button", { name: "Stop", exact: true }).click();
		// The stalled question stays out of the next conversation.
		await page.getByRole("button", { name: "New conversation" }).click();
		const chip = page
			.getByRole("article")
			.last()
			.getByRole("button", { name: /^Sc\. 1/ })
			.first();
		await askField(page).fill("Where is the brass key?");
		await askField(page).press("Enter");
		await chip.click();
		await expect(page.locator(".reader-cited")).toHaveCount(1);
		expect(await moving()).toEqual([]);
		await readScript(page);
		await marks(page).hover();
		await expect(page.getByRole("tooltip")).toBeVisible();
		await line(page, "PLANTED-PROBLEM").click();
		await page.keyboard.press("ControlOrMeta+Shift+j");
		await page
			.getByRole("dialog", { name: "Blue pencil" })
			.getByRole("button", { name: "Other ways to say this" })
			.click();
		await expect(page.locator(".reader-suggestion [role=option]")).toHaveCount(
			3,
		);
		expect(await moving()).toEqual([]);
		// Everything the Reader put on screen is fully drawn.
		const faint = await page.evaluate(() =>
			[
				...document.querySelectorAll(
					"aside *, [role=tooltip], [role=dialog], .reader-suggestion, .reader-note-mark, .reader-cited",
				),
			]
				.filter((el) => {
					const style = getComputedStyle(el);
					return (
						el.getBoundingClientRect().width > 0 &&
						style.visibility === "visible" &&
						Number(style.opacity) < 1 &&
						!el.matches(
							":disabled, [aria-disabled=true], [aria-disabled=true] *",
						)
					);
				})
				.map((el) => el.outerHTML.slice(0, 80)),
		);
		expect(faint).toEqual([]);
	});
});
