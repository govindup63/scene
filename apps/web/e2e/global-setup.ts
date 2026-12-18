import { request } from "@playwright/test";
import { ADMIN_EMAIL, BASE_URL, password } from "./helpers";

// The first account on an instance is its admin, so the admin signs up before any test runs.
export default async function globalSetup() {
	const context = await request.newContext({ baseURL: BASE_URL });
	const response = await context.post("/api/auth/sign-up/email", {
		headers: { origin: BASE_URL },
		data: { name: "Admin", email: ADMIN_EMAIL, password: password() },
	});
	if (response.status() !== 200) {
		throw new Error(`admin sign-up failed: ${response.status()}`);
	}
	await context.dispose();
}
