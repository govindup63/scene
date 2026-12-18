import type { BoardsResponse, FileResponse } from "@scene/shared";
import { unzipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { storeDocState } from "../src/realtime/persistence";
import {
	addMember,
	type Client,
	createProject,
	json,
	setup,
	type TestEnv,
} from "./helpers";

let env: TestEnv;
let asha: Client;
let ravi: Client;
let projectId: string;
let deskId: string;

beforeEach(async () => {
	env = await setup();
	asha = await env.signUp("Asha");
	ravi = await env.signUp("Ravi");
	projectId = await createProject(asha, "Monsoon");
	await addMember(asha, projectId, ravi, "editor");
	const { boards } = await json<BoardsResponse>(
		await asha.get(`/api/projects/${projectId}/boards`),
	);
	deskId = boards[0]?.id ?? "";
});

afterEach(async () => {
	await env.close();
});

function block(type: string, text: string, marks?: Record<string, object>) {
	const element = new Y.XmlElement(type);
	const content = new Y.XmlText();
	content.insert(0, text, marks);
	element.insert(0, [content]);
	return element;
}

async function writeScript() {
	const doc = new Y.Doc();
	doc
		.getXmlFragment("content")
		.insert(0, [
			block("sceneHeading", "INT. KITCHEN - NIGHT"),
			block("action", "Rain hammers the window."),
			block("character", "ARJUN"),
			block("dialogue", "We leave tonight.", { bold: {} }),
		]);
	doc.getMap("titlePage").set("title", "Monsoon");
	doc.getMap("titlePage").set("authors", "Asha");
	await storeDocState(
		env.handle.db,
		`script.${projectId}`,
		Y.encodeStateAsUpdate(doc),
	);
}

async function writeBoard() {
	const doc = new Y.Doc();
	const items = doc.getMap<Y.Map<unknown>>("items");
	const note = new Y.Map<unknown>();
	const text = new Y.Text();
	text.insert(0, "He hates the rain.");
	for (const [key, value] of Object.entries({
		id: "i1",
		type: "text",
		x: 10,
		y: 20,
		w: 200,
		h: 80,
		order: 1,
		characterId: null,
	})) {
		note.set(key, value);
	}
	note.set("text", text);
	items.set("i1", note);
	await storeDocState(
		env.handle.db,
		`board.${deskId}`,
		Y.encodeStateAsUpdate(doc),
	);
}

describe("project archive", () => {
	it("is for owners only", async () => {
		expect((await ravi.get(`/api/projects/${projectId}/archive`)).status).toBe(
			403,
		);
	});

	it("contains the script, title page, boards, characters, and files", async () => {
		await writeScript();
		await writeBoard();
		await ravi.post(`/api/projects/${projectId}/characters`, {
			name: "Arjun",
			boardId: deskId,
		});
		const form = new FormData();
		form.append("file", new Blob([new Uint8Array([7, 8, 9])]), "memo.bin");
		const { file } = await json<FileResponse>(
			await ravi.request(`/api/projects/${projectId}/files`, {
				method: "POST",
				body: form,
			}),
		);

		const response = await asha.get(`/api/projects/${projectId}/archive`);
		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toBe("application/zip");
		expect(response.headers.get("content-disposition")).toContain("attachment");
		const entries = unzipSync(new Uint8Array(await response.arrayBuffer()));
		const text = (path: string) => {
			const bytes = entries[path];
			if (!bytes) throw new Error(`missing ${path}`);
			return new TextDecoder().decode(bytes);
		};

		const fountain = text("script.fountain");
		expect(fountain).toContain("INT. KITCHEN - NIGHT");
		expect(fountain).toContain("Rain hammers the window.");
		expect(fountain).toContain("ARJUN");
		expect(fountain).toContain("**We leave tonight.**");

		expect(JSON.parse(text("title-page.json"))).toEqual({
			title: "Monsoon",
			authors: "Asha",
		});

		expect(JSON.parse(text("boards/Desk.json"))).toEqual({
			id: deskId,
			name: "Desk",
			items: [
				{
					id: "i1",
					type: "text",
					x: 10,
					y: 20,
					w: 200,
					h: 80,
					order: 1,
					characterId: null,
					text: "He hates the rain.",
				},
			],
		});

		expect(JSON.parse(text("characters.json"))).toEqual([
			{ id: expect.any(String), name: "Arjun", boardId: deskId },
		]);

		expect(entries[`files/${file.id}-memo.bin`]).toEqual(
			new Uint8Array([7, 8, 9]),
		);
	});

	it("works for an empty project", async () => {
		const response = await asha.get(`/api/projects/${projectId}/archive`);
		const entries = unzipSync(new Uint8Array(await response.arrayBuffer()));
		expect(Object.keys(entries).sort()).toEqual([
			"boards/Desk.json",
			"characters.json",
			"script.fountain",
			"title-page.json",
		]);
	});
});
