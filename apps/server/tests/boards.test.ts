import type { BoardResponse, BoardsResponse } from "@scene/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ydocs } from "../src/db/schema";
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
let meera: Client;
let projectId: string;

beforeEach(async () => {
	env = await setup();
	asha = await env.signUp("Asha");
	ravi = await env.signUp("Ravi");
	meera = await env.signUp("Meera");
	projectId = await createProject(asha);
	await addMember(asha, projectId, ravi, "editor");
	await addMember(asha, projectId, meera, "viewer");
});

afterEach(async () => {
	await env.close();
});

async function boardNames(client: Client) {
	const { boards } = await json<BoardsResponse>(
		await client.get(`/api/projects/${projectId}/boards`),
	);
	return boards.map((b) => b.name);
}

describe("boards", () => {
	it("lets editors create boards at the end of the list", async () => {
		const created = await ravi.post(`/api/projects/${projectId}/boards`, {
			name: "Arjun",
		});
		expect(created.status).toBe(201);
		const { board } = await json<BoardResponse>(created);
		expect(board).toEqual({
			id: expect.any(String),
			name: "Arjun",
			position: 1,
		});
		await ravi.post(`/api/projects/${projectId}/boards`, { name: "Mood" });
		expect(await boardNames(meera)).toEqual(["Desk", "Arjun", "Mood"]);
	});

	it("refuses viewers and bad names", async () => {
		expect(
			(await meera.post(`/api/projects/${projectId}/boards`, { name: "x" }))
				.status,
		).toBe(403);
		expect(
			(await ravi.post(`/api/projects/${projectId}/boards`, { name: "" }))
				.status,
		).toBe(400);
	});

	it("renames and reorders", async () => {
		const { board } = await json<BoardResponse>(
			await ravi.post(`/api/projects/${projectId}/boards`, { name: "Mood" }),
		);
		const renamed = await ravi.patch(`/api/boards/${board.id}`, {
			name: "The house",
			position: 0,
		});
		expect(renamed.status).toBe(200);
		expect(await renamed.json()).toEqual({
			board: { id: board.id, name: "The house", position: 0 },
		});
		expect(
			(await meera.patch(`/api/boards/${board.id}`, { name: "x" })).status,
		).toBe(403);
	});

	it("deletes a board and its document", async () => {
		const { board } = await json<BoardResponse>(
			await ravi.post(`/api/projects/${projectId}/boards`, { name: "Mood" }),
		);
		await env.handle.db.insert(ydocs).values({
			name: `board.${board.id}`,
			projectId,
			data: new Uint8Array([0, 0]),
		});
		expect((await meera.del(`/api/boards/${board.id}`)).status).toBe(403);
		expect((await ravi.del(`/api/boards/${board.id}`)).status).toBe(204);
		expect(await boardNames(asha)).toEqual(["Desk"]);
		const docs = await env.handle.db
			.select()
			.from(ydocs)
			.where(eq(ydocs.name, `board.${board.id}`));
		expect(docs).toEqual([]);
		expect(
			(await ravi.patch(`/api/boards/${board.id}`, { name: "x" })).status,
		).toBe(404);
	});

	it("hides boards from non-members", async () => {
		const stranger = await env.signUp("Stranger");
		const { board } = await json<BoardResponse>(
			await ravi.post(`/api/projects/${projectId}/boards`, { name: "Mood" }),
		);
		expect(
			(await stranger.patch(`/api/boards/${board.id}`, { name: "x" })).status,
		).toBe(404);
		expect((await stranger.del(`/api/boards/${board.id}`)).status).toBe(404);
	});
});
