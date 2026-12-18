import type {
	BoardResponse,
	BoardsResponse,
	CharacterResponse,
	CharactersResponse,
} from "@scene/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
let deskId: string;

beforeEach(async () => {
	env = await setup();
	asha = await env.signUp("Asha");
	ravi = await env.signUp("Ravi");
	meera = await env.signUp("Meera");
	projectId = await createProject(asha);
	await addMember(asha, projectId, ravi, "editor");
	await addMember(asha, projectId, meera, "viewer");
	const { boards } = await json<BoardsResponse>(
		await asha.get(`/api/projects/${projectId}/boards`),
	);
	deskId = boards[0]?.id ?? "";
});

afterEach(async () => {
	await env.close();
});

async function create(name: string, boardId: string | null = deskId) {
	return ravi.post(`/api/projects/${projectId}/characters`, { name, boardId });
}

describe("characters", () => {
	it("creates and lists characters", async () => {
		const response = await create("Arjun");
		expect(response.status).toBe(201);
		const { character } = await json<CharacterResponse>(response);
		expect(character).toEqual({
			id: expect.any(String),
			name: "Arjun",
			boardId: deskId,
		});
		await create("Meera", null);
		const { characters } = await json<CharactersResponse>(
			await meera.get(`/api/projects/${projectId}/characters`),
		);
		expect(characters.map((ch) => ch.name).sort()).toEqual(["Arjun", "Meera"]);
	});

	it("refuses a duplicate name regardless of case and spacing", async () => {
		await create("Arjun Singh");
		const dup = await create("  arjun   SINGH ");
		expect(dup.status).toBe(409);
		expect(await dup.json()).toEqual({
			error: { code: "conflict", message: expect.any(String) },
		});
	});

	it("allows the same name in another project", async () => {
		await create("Arjun");
		const other = await createProject(ravi, "Other");
		const response = await ravi.post(`/api/projects/${other}/characters`, {
			name: "Arjun",
			boardId: null,
		});
		expect(response.status).toBe(201);
	});

	it("renames, refusing a clash, and moves between boards", async () => {
		const { character } = await json<CharacterResponse>(await create("Arjun"));
		await create("Meera");
		expect(
			(await ravi.patch(`/api/characters/${character.id}`, { name: "MEERA" }))
				.status,
		).toBe(409);

		const { board } = await json<BoardResponse>(
			await ravi.post(`/api/projects/${projectId}/boards`, { name: "Arjun" }),
		);
		const renamed = await ravi.patch(`/api/characters/${character.id}`, {
			name: "Arjun Rao",
			boardId: board.id,
		});
		expect(await renamed.json()).toEqual({
			character: { id: character.id, name: "Arjun Rao", boardId: board.id },
		});
		const sameName = await ravi.patch(`/api/characters/${character.id}`, {
			name: "arjun rao",
		});
		expect(sameName.status).toBe(200);
	});

	it("refuses a board from another project", async () => {
		const other = await createProject(ravi, "Other");
		const { boards } = await json<BoardsResponse>(
			await ravi.get(`/api/projects/${other}/boards`),
		);
		expect((await create("Arjun", boards[0]?.id ?? "")).status).toBe(400);
	});

	it("lets viewers read but not change", async () => {
		const { character } = await json<CharacterResponse>(await create("Arjun"));
		expect(
			(
				await meera.post(`/api/projects/${projectId}/characters`, {
					name: "X",
					boardId: null,
				})
			).status,
		).toBe(403);
		expect(
			(await meera.patch(`/api/characters/${character.id}`, { name: "Y" }))
				.status,
		).toBe(403);
		expect((await meera.del(`/api/characters/${character.id}`)).status).toBe(
			403,
		);
	});

	it("deletes a character, and a deleted board leaves its characters without one", async () => {
		const { character } = await json<CharacterResponse>(await create("Arjun"));
		expect((await ravi.del(`/api/characters/${character.id}`)).status).toBe(
			204,
		);
		expect((await ravi.del(`/api/characters/${character.id}`)).status).toBe(
			404,
		);

		const { board } = await json<BoardResponse>(
			await ravi.post(`/api/projects/${projectId}/boards`, { name: "Meera" }),
		);
		await create("Meera", board.id);
		await ravi.del(`/api/boards/${board.id}`);
		const { characters } = await json<CharactersResponse>(
			await ravi.get(`/api/projects/${projectId}/characters`),
		);
		expect(characters).toEqual([
			{ id: expect.any(String), name: "Meera", boardId: null },
		]);
	});

	it("hides characters from non-members", async () => {
		const stranger = await env.signUp("Stranger");
		const { character } = await json<CharacterResponse>(await create("Arjun"));
		expect(
			(await stranger.patch(`/api/characters/${character.id}`, { name: "x" }))
				.status,
		).toBe(404);
	});
});
