import type {
	AdminUsersResponse,
	CreateInvitationResponse,
	ResetLinkResponse,
} from "@scene/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type Client,
	createProject,
	json,
	setup,
	type TestEnv,
} from "./helpers";

let env: TestEnv;
let admin: Client;
let ravi: Client;

beforeEach(async () => {
	env = await setup();
	admin = await env.signUp("Asha");
	ravi = await env.signUp("Ravi");
});

afterEach(async () => {
	await env.close();
});

describe("admin access", () => {
	it("refuses non-admins with 403 and anonymous callers with 401", async () => {
		expect((await ravi.get("/api/admin/settings")).status).toBe(403);
		expect((await ravi.get("/api/admin/users")).status).toBe(403);
		expect((await env.request("/api/admin/settings")).status).toBe(401);
	});
});

describe("settings", () => {
	it("reads and changes sign-up mode and upload limit", async () => {
		expect(await json(await admin.get("/api/admin/settings"))).toEqual({
			signupMode: "open",
			maxUploadBytes: 52428800,
		});
		const changed = await admin.patch("/api/admin/settings", {
			signupMode: "invite_only",
			maxUploadBytes: 1000,
		});
		expect(await changed.json()).toEqual({
			signupMode: "invite_only",
			maxUploadBytes: 1000,
		});
		const instance = await json<{ signupMode: string }>(
			await env.request("/api/instance"),
		);
		expect(instance.signupMode).toBe("invite_only");
		expect(
			(await admin.patch("/api/admin/settings", { maxUploadBytes: -5 })).status,
		).toBe(400);
	});

	it("needs a valid invitation to sign up in invite-only mode", async () => {
		await admin.patch("/api/admin/settings", { signupMode: "invite_only" });
		const refused = await env.request("/api/auth/sign-up/email", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				name: "Stranger",
				email: "stranger@example.org",
				password: "long enough password",
			}),
		});
		expect(refused.status).toBe(403);
		expect(await refused.json()).toEqual({
			error: { code: "forbidden", message: expect.any(String) },
		});
		await expect(
			env.signUp("Bogus", { invite: "not-a-token" }),
		).rejects.toThrow(/403/);

		const projectId = await createProject(admin);
		const bound = await json<CreateInvitationResponse>(
			await admin.post(`/api/projects/${projectId}/invitations`, {
				role: "editor",
				email: "meera@example.org",
			}),
		);
		const boundToken = bound.url.replace("/invite/", "");
		await expect(env.signUp("Kabir", { invite: boundToken })).rejects.toThrow(
			/403/,
		);
		const meera = await env.signUp("Meera", { invite: boundToken });
		expect((await meera.get("/api/me")).status).toBe(200);
	});
});

describe("users", () => {
	it("lists accounts", async () => {
		const { users } = await json<AdminUsersResponse>(
			await admin.get("/api/admin/users"),
		);
		expect(users).toEqual(
			expect.arrayContaining([
				{
					id: admin.id,
					name: "Asha",
					email: "asha@example.org",
					isAdmin: true,
					disabled: false,
					createdAt: expect.any(String),
				},
				{
					id: ravi.id,
					name: "Ravi",
					email: "ravi@example.org",
					isAdmin: false,
					disabled: false,
					createdAt: expect.any(String),
				},
			]),
		);
	});

	it("disables and re-enables an account", async () => {
		const disabled = await admin.patch(`/api/admin/users/${ravi.id}`, {
			disabled: true,
		});
		expect(disabled.status).toBe(200);
		expect(await disabled.json()).toMatchObject({
			id: ravi.id,
			disabled: true,
		});
		expect((await ravi.get("/api/me")).status).toBe(401);
		expect((await env.signIn("ravi@example.org")).status).not.toBe(200);

		await admin.patch(`/api/admin/users/${ravi.id}`, { disabled: false });
		expect((await env.signIn("ravi@example.org")).status).toBe(200);
	});

	it("promotes and demotes admins but keeps one enabled admin", async () => {
		expect(
			(await admin.patch(`/api/admin/users/${admin.id}`, { isAdmin: false }))
				.status,
		).toBe(409);
		expect(
			(await admin.patch(`/api/admin/users/${admin.id}`, { disabled: true }))
				.status,
		).toBe(409);

		const promoted = await admin.patch(`/api/admin/users/${ravi.id}`, {
			isAdmin: true,
		});
		expect(await promoted.json()).toMatchObject({ isAdmin: true });
		expect((await ravi.get("/api/admin/settings")).status).toBe(200);
		expect(
			(await admin.patch(`/api/admin/users/${admin.id}`, { isAdmin: false }))
				.status,
		).toBe(200);
		expect((await admin.get("/api/admin/settings")).status).toBe(403);
	});

	it("answers 404 for an unknown user", async () => {
		expect(
			(await admin.patch("/api/admin/users/nobody", { disabled: true })).status,
		).toBe(404);
		expect(
			(await admin.post("/api/admin/users/nobody/reset-link")).status,
		).toBe(404);
	});
});

describe("password reset links", () => {
	it("issues a single-use link that sets a new password", async () => {
		const response = await admin.post(`/api/admin/users/${ravi.id}/reset-link`);
		expect(response.status).toBe(200);
		const link = await json<ResetLinkResponse>(response);
		expect(link.url).toMatch(/^\/reset\/[A-Za-z0-9_-]+$/);
		expect(new Date(link.expiresAt).getTime()).toBeGreaterThan(Date.now());
		const token = link.url.replace("/reset/", "");

		expect(
			await json(await env.request(`/api/password-reset/${token}`)),
		).toEqual({ email: "ravi@example.org" });

		const tooShort = await env.request(`/api/password-reset/${token}`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ newPassword: "short" }),
		});
		expect(tooShort.status).toBe(400);

		const reset = await env.request(`/api/password-reset/${token}`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ newPassword: "a brand new password" }),
		});
		expect(reset.status).toBe(204);
		expect(
			(await env.signIn("ravi@example.org", "a brand new password")).status,
		).toBe(200);
		expect((await env.signIn("ravi@example.org")).status).toBe(401);

		expect((await env.request(`/api/password-reset/${token}`)).status).toBe(
			404,
		);
		const reuse = await env.request(`/api/password-reset/${token}`, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ newPassword: "another new password" }),
		});
		expect(reuse.status).toBe(404);
	});

	it("does not know made-up tokens", async () => {
		expect((await env.request("/api/password-reset/nope")).status).toBe(404);
	});
});
