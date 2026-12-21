import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import {
	addMember,
	BASE_URL,
	createProject,
	openScript,
	saveStatus,
	scriptLines,
	send,
	signUp,
} from "./helpers";

const SAMPLE = new URL(
	"../../../packages/script/tests/fixtures/sample.fountain",
	import.meta.url,
);

async function downloadFrom(page: Page, item: string) {
	await page.getByRole("button", { name: "Export", exact: true }).click();
	const downloading = page.waitForEvent("download");
	await page.getByRole("menuitem", { name: item }).click();
	const download = await downloading;
	const path = await download.path();
	return { name: download.suggestedFilename(), bytes: await readFile(path) };
}

// Names of the entries in a zip file, from its central directory.
function zipEntries(zip: Buffer): string[] {
	const names: string[] = [];
	let at = zip.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
	while (at !== -1) {
		const nameLength = zip.readUInt16LE(at + 28);
		const extraLength = zip.readUInt16LE(at + 30);
		const commentLength = zip.readUInt16LE(at + 32);
		names.push(zip.toString("utf8", at + 46, at + 46 + nameLength));
		at = zip.indexOf(
			Buffer.from([0x50, 0x4b, 0x01, 0x02]),
			at + 46 + nameLength + extraLength + commentLength,
		);
	}
	return names;
}

// Quickstart scenario 7 and User Story 7.
test("import a Fountain file, export it back unchanged, export a PDF, and download the archive", async ({
	browser,
}) => {
	const owner = await signUp(browser, "Exporter");
	const projectId = await createProject(owner, "Last Train");
	const { page } = owner;
	await openScript(page, projectId);

	// An uploaded file, to find in the archive.
	const boardsBody = await (
		await send(owner.context, "GET", `/api/projects/${projectId}/boards`)
	).json();
	expect(boardsBody.boards).toHaveLength(1);
	const uploaded = await owner.context.request.post(
		`/api/projects/${projectId}/files`,
		{
			headers: { origin: BASE_URL },
			multipart: {
				file: {
					name: "ticket.txt",
					mimeType: "text/plain",
					buffer: Buffer.from("Platform four"),
				},
			},
		},
	);
	expect(uploaded.status()).toBe(201);
	const { file } = await uploaded.json();

	const sample = await readFile(SAMPLE, "utf8");
	await page.getByRole("button", { name: "Export", exact: true }).click();
	const choosing = page.waitForEvent("filechooser");
	await page.getByRole("menuitem", { name: "Import Fountain…" }).click();
	await (await choosing).setFiles({
		name: "sample.fountain",
		mimeType: "text/plain",
		buffer: Buffer.from(sample),
	});
	await expect(page.getByRole("dialog")).toContainText("Replace the script?");
	await page.getByRole("button", { name: "Replace script" }).click();
	await expect(saveStatus(page)).toHaveText("Saved");

	const lines = await scriptLines(page);
	expect(lines[0]).toBe("action:FADE IN:");
	expect(lines).toContain("scene_heading:EXT. PUNE RAILWAY STATION - NIGHT");
	expect(lines).toContain("character:GUARD");
	expect(lines).toContain("parenthetical:shouting");
	expect(lines).toContain("dialogue:Wait! Hold the door!");
	await page.getByRole("button", { name: "Title page" }).click();
	await expect(page.getByRole("dialog").getByLabel("Title")).toHaveValue(
		"The Last Train to Pune",
	);
	await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
	await expect(page.getByRole("dialog")).toHaveCount(0);

	// Fountain out equals the file that went in.
	const fountain = await downloadFrom(page, "Export Fountain");
	expect(fountain.name).toMatch(/\.fountain$/);
	expect(fountain.bytes.toString("utf8")).toBe(sample);

	// The same after a reload, read back from the server.
	await page.reload();
	await expect(saveStatus(page)).toHaveText("Saved");
	expect(
		(await downloadFrom(page, "Export Fountain")).bytes.toString("utf8"),
	).toBe(sample);

	const pdf = await downloadFrom(page, "Export PDF");
	expect(pdf.name).toMatch(/\.pdf$/);
	expect(pdf.bytes.subarray(0, 4).toString("latin1")).toBe("%PDF");
	expect(pdf.bytes.length).toBeGreaterThan(2000);

	const archive = await downloadFrom(page, "Download project archive");
	expect(archive.name).toMatch(/\.zip$/);
	expect(archive.bytes.subarray(0, 4)).toEqual(
		Buffer.from([0x50, 0x4b, 0x03, 0x04]),
	);
	const entries = zipEntries(archive.bytes);
	expect(entries).toContain("script.fountain");
	expect(entries).toContain("title-page.json");
	expect(entries).toContain("characters.json");
	expect(entries).toContain("boards/Desk.json");
	expect(entries).toContain(`files/${file.id}-ticket.txt`);
});

test("a viewer can export the script but cannot import or download the archive", async ({
	browser,
}) => {
	const owner = await signUp(browser, "Owner");
	const projectId = await createProject(owner, "Shared");
	await openScript(owner.page, projectId);
	await owner.page.getByLabel("Script", { exact: true }).click();
	await owner.page.keyboard.type("int. office - day");
	await expect(saveStatus(owner.page)).toHaveText("Saved");

	const viewer = await signUp(browser, "Reader");
	await addMember(owner, projectId, viewer, "viewer");
	await openScript(viewer.page, projectId);
	const fountain = await downloadFrom(viewer.page, "Export Fountain");
	expect(fountain.bytes.toString("utf8")).toMatch(/int\. office - day/i);
	const pdf = await downloadFrom(viewer.page, "Export PDF");
	expect(pdf.bytes.subarray(0, 4).toString("latin1")).toBe("%PDF");

	await viewer.page
		.getByRole("button", { name: "Export", exact: true })
		.click();
	await expect(
		viewer.page.getByRole("menuitem", { name: "Import Fountain…" }),
	).toHaveCount(0);
	await expect(
		viewer.page.getByRole("menuitem", { name: "Download project archive" }),
	).toHaveCount(0);
	const archive = await send(
		viewer.context,
		"GET",
		`/api/projects/${projectId}/archive`,
	);
	expect(archive.status()).toBe(403);
});

test("a script with lines Courier cannot draw says which before the PDF is made", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Lekhak");
	const projectId = await createProject(writer, "Ghar");
	const { page } = writer;
	await openScript(page, projectId);
	await page.getByLabel("Script", { exact: true }).click();
	await page.keyboard.type("int. ghar - raat");
	await page.keyboard.press("Enter");
	await page.keyboard.type("राम दरवाज़ा खोलता है।");
	await expect(saveStatus(page)).toHaveText("Saved");

	await page.getByRole("button", { name: "Export", exact: true }).click();
	await page.getByRole("menuitem", { name: "Export PDF" }).click();
	const warning = page.getByRole("dialog", {
		name: "Some lines would print as question marks",
	});
	await expect(warning).toContainText("covers Latin text only");
	await expect(warning).toContainText("राम दरवाज़ा खोलता है।");
	await expect(warning).not.toContainText("int. ghar - raat");
	await warning.getByRole("button", { name: "Cancel" }).click();
	await expect(warning).toHaveCount(0);

	await page.getByRole("button", { name: "Export", exact: true }).click();
	await page.getByRole("menuitem", { name: "Export PDF" }).click();
	const downloading = page.waitForEvent("download");
	await page.getByRole("button", { name: "Export anyway" }).click();
	const download = await downloading;
	const bytes = await readFile(await download.path());
	expect(bytes.subarray(0, 4).toString("latin1")).toBe("%PDF");
});
