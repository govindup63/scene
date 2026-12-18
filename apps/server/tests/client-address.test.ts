import { afterEach, describe, expect, it, vi } from "vitest";
import { CLIENT_IP_HEADER } from "../src/auth/auth";
import { PUBLIC_URL, setup, type TestEnv } from "./helpers";

let env: TestEnv;

afterEach(async () => {
	await env.close();
});

// Sends a sign-in request as if it came over a socket from `remoteAddress`, and returns the
// client address the auth handler was given.
async function addressSeenByAuth(
	headers: Record<string, string>,
	remoteAddress = "203.0.113.5",
): Promise<string | null> {
	const handler = vi.spyOn(env.scene.auth, "handler");
	await env.scene.app.request(
		`${PUBLIC_URL}/api/auth/sign-in/email`,
		{
			method: "POST",
			headers: {
				origin: PUBLIC_URL,
				"content-type": "application/json",
				...headers,
			},
			body: JSON.stringify({ email: "nobody@example.org", password: "x" }),
		},
		{ incoming: { socket: { remoteAddress } } },
	);
	const request = handler.mock.calls.at(-1)?.[0] as Request;
	return request.headers.get(CLIENT_IP_HEADER);
}

describe("client address for sign-in rate limiting", () => {
	it("uses the socket's address and ignores X-Forwarded-For by default", async () => {
		env = await setup();
		expect(await addressSeenByAuth({ "x-forwarded-for": "198.51.100.7" })).toBe(
			"203.0.113.5",
		);
	});

	it("does not let a client choose its own address", async () => {
		env = await setup();
		expect(await addressSeenByAuth({ [CLIENT_IP_HEADER]: "192.0.2.99" })).toBe(
			"203.0.113.5",
		);
	});

	it("uses the left-most X-Forwarded-For entry behind a trusted proxy", async () => {
		env = await setup({ config: { trustProxy: true } });
		expect(
			await addressSeenByAuth({
				"x-forwarded-for": "198.51.100.7, 10.0.0.2",
			}),
		).toBe("198.51.100.7");
	});

	it("falls back to the socket's address behind a trusted proxy with no header", async () => {
		env = await setup({ config: { trustProxy: true } });
		expect(await addressSeenByAuth({})).toBe("203.0.113.5");
	});

	it("tells Better Auth to read the address from that header", async () => {
		env = await setup();
		expect(
			env.scene.auth.options.advanced?.ipAddress?.ipAddressHeaders,
		).toEqual([CLIENT_IP_HEADER]);
	});
});
