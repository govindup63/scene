import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { user } from "../src/db/schema";
import { cookieFrom, json, setup, type TestEnv } from "./helpers";

let env: TestEnv;

beforeEach(async () => {
	env = await setup();
});

afterEach(async () => {
	await env.close();
});

describe("instance", () => {
	it("reports open sign-up and no users on a fresh instance", async () => {
		const response = await env.request("/api/instance");
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({
			signupMode: "open",
			hasUsers: false,
			maxUploadBytes: 52428800,
		});
	});

	it("reports users once someone signs up", async () => {
		await env.signUp("Asha");
		const body = await json<{ hasUsers: boolean }>(
			await env.request("/api/instance"),
		);
		expect(body.hasUsers).toBe(true);
	});
});

describe("accounts", () => {
	it("makes the first account the admin and later ones regular users", async () => {
		const asha = await env.signUp("Asha");
		const ravi = await env.signUp("Ravi");
		expect(await json(await asha.get("/api/me"))).toEqual({
			user: {
				id: asha.id,
				name: "Asha",
				email: "asha@example.org",
				isAdmin: true,
			},
		});
		const me = await json<{ user: { isAdmin: boolean } }>(
			await ravi.get("/api/me"),
		);
		expect(me.user.isAdmin).toBe(false);
	});

	it("signs in with the right password and refuses the wrong one", async () => {
		await env.signUp("Asha");
		const ok = await env.signIn("asha@example.org");
		expect(ok.status).toBe(200);
		expect(cookieFrom(ok)).toContain("session_token");
		const bad = await env.signIn("asha@example.org", "wrong password!");
		expect(bad.status).toBe(401);
	});

	it("answers 401 with the error shape when there is no session", async () => {
		const response = await env.request("/api/me");
		expect(response.status).toBe(401);
		expect(await response.json()).toEqual({
			error: { code: "unauthenticated", message: expect.any(String) },
		});
	});

	it("refuses a disabled account, both its open session and a new sign-in", async () => {
		await env.signUp("Asha");
		const ravi = await env.signUp("Ravi");
		await env.handle.db
			.update(user)
			.set({ banned: true })
			.where(eq(user.id, ravi.id));
		expect((await ravi.get("/api/me")).status).toBe(401);
		const signIn = await env.signIn("ravi@example.org");
		expect(signIn.status).not.toBe(200);
		expect(cookieFrom(signIn)).not.toContain("session_token=");
	});
});
