import type {
	CreateInvitationResponse,
	InvitationsResponse,
	MembersResponse,
} from "@scene/shared";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { invitations } from "../src/db/schema";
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

beforeEach(async () => {
	env = await setup();
	asha = await env.signUp("Asha");
	ravi = await env.signUp("Ravi");
	projectId = await createProject(asha, "Monsoon");
});

afterEach(async () => {
	await env.close();
});

async function invite(
	body: { role: "editor" | "viewer"; email?: string },
	owner = asha,
) {
	const response = await owner.post(
		`/api/projects/${projectId}/invitations`,
		body,
	);
	expect(response.status).toBe(201);
	const created = await json<CreateInvitationResponse>(response);
	const token = created.url.replace("/invite/", "");
	return { ...created, token };
}

async function roleOf(userId: string): Promise<string | undefined> {
	const { members } = await json<MembersResponse>(
		await asha.get(`/api/projects/${projectId}/members`),
	);
	return members.find((m) => m.userId === userId)?.role;
}

describe("invitations", () => {
	it("creates a link, shows it to anyone, and adds the person who accepts", async () => {
		const created = await invite({ role: "editor" });
		expect(created.url).toMatch(/^\/invite\/[A-Za-z0-9_-]+$/);
		expect(created.invitation).toEqual({
			id: expect.any(String),
			email: null,
			role: "editor",
			expiresAt: expect.any(String),
		});

		const info = await env.request(`/api/invitations/${created.token}`);
		expect(await info.json()).toEqual({
			projectName: "Monsoon",
			role: "editor",
			email: null,
		});

		const accepted = await ravi.post(
			`/api/invitations/${created.token}/accept`,
		);
		expect(accepted.status).toBe(200);
		expect(await accepted.json()).toEqual({ projectId });
		expect(await roleOf(ravi.id)).toBe("editor");
	});

	it("refuses a used token with 409 and hides it afterwards", async () => {
		const { token } = await invite({ role: "viewer" });
		await ravi.post(`/api/invitations/${token}/accept`);
		const meera = await env.signUp("Meera");
		const again = await meera.post(`/api/invitations/${token}/accept`);
		expect(again.status).toBe(409);
		expect((await env.request(`/api/invitations/${token}`)).status).toBe(404);
	});

	it("refuses an expired token", async () => {
		const { token, invitation } = await invite({ role: "viewer" });
		await env.handle.db
			.update(invitations)
			.set({ expiresAt: new Date(Date.now() - 1000) })
			.where(eq(invitations.id, invitation.id));
		expect((await env.request(`/api/invitations/${token}`)).status).toBe(404);
		expect((await ravi.post(`/api/invitations/${token}/accept`)).status).toBe(
			404,
		);
	});

	it("only lets the named address accept an email invitation", async () => {
		const meera = await env.signUp("Meera");
		const { token } = await invite({
			role: "editor",
			email: "Meera@example.org",
		});
		const info = await json<{ email: string }>(
			await env.request(`/api/invitations/${token}`),
		);
		expect(info.email).toBe("Meera@example.org");
		expect((await ravi.post(`/api/invitations/${token}/accept`)).status).toBe(
			403,
		);
		expect((await meera.post(`/api/invitations/${token}/accept`)).status).toBe(
			200,
		);
	});

	it("needs a session to accept", async () => {
		const { token } = await invite({ role: "viewer" });
		const response = await env.request(`/api/invitations/${token}/accept`, {
			method: "POST",
		});
		expect(response.status).toBe(401);
	});

	it("lists pending invitations and revokes them", async () => {
		const first = await invite({ role: "editor" });
		const second = await invite({ role: "viewer", email: "x@example.org" });
		await ravi.post(`/api/invitations/${first.token}/accept`);
		const { invitations: pending } = await json<InvitationsResponse>(
			await asha.get(`/api/projects/${projectId}/invitations`),
		);
		expect(pending.map((i) => i.id)).toEqual([second.invitation.id]);

		const revoked = await asha.del(
			`/api/projects/${projectId}/invitations/${second.invitation.id}`,
		);
		expect(revoked.status).toBe(204);
		expect((await env.request(`/api/invitations/${second.token}`)).status).toBe(
			404,
		);
	});

	it("does not lower the role of someone who is already a member", async () => {
		const { token } = await invite({ role: "viewer" });
		const accepted = await asha.post(`/api/invitations/${token}/accept`);
		expect(accepted.status).toBe(200);
		expect(await roleOf(asha.id)).toBe("owner");
	});

	it("only lets owners manage invitations", async () => {
		await addMember(asha, projectId, ravi, "editor");
		expect(
			(
				await ravi.post(`/api/projects/${projectId}/invitations`, {
					role: "viewer",
				})
			).status,
		).toBe(403);
		expect(
			(await ravi.get(`/api/projects/${projectId}/invitations`)).status,
		).toBe(403);
		expect(
			(
				await asha.post(`/api/projects/${projectId}/invitations`, {
					role: "owner",
				})
			).status,
		).toBe(400);
	});
});

describe("members", () => {
	it("lists members with name, email, and role for any member", async () => {
		await addMember(asha, projectId, ravi, "viewer");
		const response = await ravi.get(`/api/projects/${projectId}/members`);
		expect(response.status).toBe(200);
		const { members } = await json<MembersResponse>(response);
		expect(members).toEqual(
			expect.arrayContaining([
				{
					userId: asha.id,
					name: "Asha",
					email: "asha@example.org",
					role: "owner",
				},
				{
					userId: ravi.id,
					name: "Ravi",
					email: "ravi@example.org",
					role: "viewer",
				},
			]),
		);
	});

	it("lets an owner change a role, and the new role applies at once", async () => {
		await addMember(asha, projectId, ravi, "editor");
		const changed = await asha.patch(
			`/api/projects/${projectId}/members/${ravi.id}`,
			{ role: "viewer" },
		);
		expect(changed.status).toBe(200);
		expect(await changed.json()).toEqual({
			member: {
				userId: ravi.id,
				name: "Ravi",
				email: "ravi@example.org",
				role: "viewer",
			},
		});
		expect(
			(await ravi.patch(`/api/projects/${projectId}`, { name: "x" })).status,
		).toBe(403);
	});

	it("keeps at least one owner", async () => {
		await addMember(asha, projectId, ravi, "editor");
		const demote = await asha.patch(
			`/api/projects/${projectId}/members/${asha.id}`,
			{ role: "editor" },
		);
		expect(demote.status).toBe(409);
		expect(
			(await asha.del(`/api/projects/${projectId}/members/${asha.id}`)).status,
		).toBe(409);

		await asha.patch(`/api/projects/${projectId}/members/${ravi.id}`, {
			role: "owner",
		});
		expect(
			(await asha.del(`/api/projects/${projectId}/members/${asha.id}`)).status,
		).toBe(204);
		expect((await asha.get(`/api/projects/${projectId}`)).status).toBe(404);
	});

	it("lets a member leave and stops non-owners removing others", async () => {
		const meera = await env.signUp("Meera");
		await addMember(asha, projectId, ravi, "editor");
		await addMember(asha, projectId, meera, "viewer");
		expect(
			(await ravi.del(`/api/projects/${projectId}/members/${meera.id}`)).status,
		).toBe(403);
		expect(
			(await meera.del(`/api/projects/${projectId}/members/${meera.id}`))
				.status,
		).toBe(204);
		expect((await meera.get(`/api/projects/${projectId}`)).status).toBe(404);
	});

	it("removes a member so they get 404 afterwards", async () => {
		await addMember(asha, projectId, ravi, "editor");
		expect(
			(await asha.del(`/api/projects/${projectId}/members/${ravi.id}`)).status,
		).toBe(204);
		expect((await ravi.get(`/api/projects/${projectId}`)).status).toBe(404);
		expect(
			(await asha.del(`/api/projects/${projectId}/members/${ravi.id}`)).status,
		).toBe(404);
	});

	it("rejects an unknown role", async () => {
		await addMember(asha, projectId, ravi, "editor");
		expect(
			(
				await asha.patch(`/api/projects/${projectId}/members/${ravi.id}`, {
					role: "admin",
				})
			).status,
		).toBe(400);
	});
});
