import type {
	BoardsResponse,
	ProjectResponse,
	ProjectsResponse,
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

beforeEach(async () => {
	env = await setup();
	asha = await env.signUp("Asha");
});

afterEach(async () => {
	await env.close();
});

describe("projects", () => {
	it("creates a project, makes the caller owner, and adds a Desk board", async () => {
		const response = await asha.post("/api/projects", {
			name: "Monsoon",
			format: "film",
		});
		expect(response.status).toBe(201);
		const { project } = await json<{ project: ProjectResponse["project"] }>(
			response,
		);
		expect(project).toEqual({
			id: expect.any(String),
			name: "Monsoon",
			format: "film",
			createdAt: expect.any(String),
			updatedAt: expect.any(String),
		});

		const got = await json<ProjectResponse>(
			await asha.get(`/api/projects/${project.id}`),
		);
		expect(got.role).toBe("owner");
		expect(got.project.name).toBe("Monsoon");

		const boards = await json<BoardsResponse>(
			await asha.get(`/api/projects/${project.id}/boards`),
		);
		expect(boards.boards).toEqual([
			{ id: expect.any(String), name: "Desk", position: 0 },
		]);
	});

	it("rejects an invalid name or format", async () => {
		expect(
			(await asha.post("/api/projects", { name: "", format: "film" })).status,
		).toBe(400);
		const bad = await asha.post("/api/projects", {
			name: "X",
			format: "comic",
		});
		expect(bad.status).toBe(400);
		expect(await bad.json()).toEqual({
			error: { code: "invalid_request", message: expect.any(String) },
		});
	});

	it("requires a session", async () => {
		const response = await env.request("/api/projects");
		expect(response.status).toBe(401);
	});

	it("lists only the caller's projects with their role", async () => {
		const ravi = await env.signUp("Ravi");
		const mine = await createProject(asha, "Mine");
		await createProject(ravi, "His");
		const shared = await createProject(ravi, "Shared");
		await addMember(ravi, shared, asha, "viewer");

		const { projects } = await json<ProjectsResponse>(
			await asha.get("/api/projects"),
		);
		const byId = Object.fromEntries(projects.map((p) => [p.id, p]));
		expect(Object.keys(byId).sort()).toEqual([mine, shared].sort());
		expect(byId[mine]?.role).toBe("owner");
		expect(byId[shared]?.role).toBe("viewer");
	});

	it("lets editors rename and change format, not viewers", async () => {
		const ravi = await env.signUp("Ravi");
		const meera = await env.signUp("Meera");
		const id = await createProject(asha, "Old");
		await addMember(asha, id, ravi, "editor");
		await addMember(asha, id, meera, "viewer");

		const renamed = await ravi.patch(`/api/projects/${id}`, {
			name: "New",
			format: "tv",
		});
		expect(renamed.status).toBe(200);
		const body = await json<{ project: { name: string; format: string } }>(
			renamed,
		);
		expect(body.project).toMatchObject({ name: "New", format: "tv" });

		const refused = await meera.patch(`/api/projects/${id}`, { name: "Nope" });
		expect(refused.status).toBe(403);
		expect(await refused.json()).toEqual({
			error: { code: "forbidden", message: expect.any(String) },
		});
	});

	it("deletes only with the right confirmation and only for owners", async () => {
		const ravi = await env.signUp("Ravi");
		const id = await createProject(asha, "Gone");
		await addMember(asha, id, ravi, "editor");

		expect(
			(await ravi.del(`/api/projects/${id}`, { confirmName: "Gone" })).status,
		).toBe(403);
		expect(
			(await asha.del(`/api/projects/${id}`, { confirmName: "gone" })).status,
		).toBe(400);
		expect(
			(await asha.del(`/api/projects/${id}`, { confirmName: "Gone" })).status,
		).toBe(204);
		expect((await asha.get(`/api/projects/${id}`)).status).toBe(404);
		const { projects } = await json<ProjectsResponse>(
			await asha.get("/api/projects"),
		);
		expect(projects).toEqual([]);
	});

	it("answers 404 to a signed-in non-member for every project route", async () => {
		const stranger = await env.signUp("Stranger");
		const id = await createProject(asha, "Secret");
		const attempts: Array<[string, string, unknown?]> = [
			["GET", `/api/projects/${id}`],
			["PATCH", `/api/projects/${id}`, { name: "x" }],
			["DELETE", `/api/projects/${id}`, { confirmName: "Secret" }],
			["GET", `/api/projects/${id}/archive`],
			["GET", `/api/projects/${id}/members`],
			["GET", `/api/projects/${id}/invitations`],
			["POST", `/api/projects/${id}/invitations`, { role: "editor" }],
			["GET", `/api/projects/${id}/boards`],
			["POST", `/api/projects/${id}/boards`, { name: "x" }],
			["GET", `/api/projects/${id}/characters`],
			["POST", `/api/projects/${id}/characters`, { name: "x", boardId: null }],
		];
		for (const [method, path, body] of attempts) {
			const response = await stranger.request(path, {
				method,
				headers: { "content-type": "application/json" },
				body: body === undefined ? undefined : JSON.stringify(body),
			});
			expect(response.status, `${method} ${path}`).toBe(404);
		}
		expect((await env.request(`/api/projects/${id}`)).status).toBe(401);
	});
});
