import { expect, test } from "@playwright/test";
import {
	ADMIN_EMAIL,
	createProject,
	inviteToken,
	password,
	send,
	signInAdmin,
	signUp,
	uniqueEmail,
} from "./helpers";

// User Story 2. Installing with Docker and restarting the instance (scenarios 1 and 4) need
// Docker and are not covered here.

test("the first account is the admin and can reach the admin settings", async ({
	page,
	browser,
}) => {
	await page.goto("/sign-in");
	await page.getByLabel("Email").fill(ADMIN_EMAIL);
	await page.getByLabel("Password").fill(password());
	await page.getByRole("button", { name: "Sign in" }).click();
	// Admin lives in the account menu.
	await page.getByRole("button", { name: /^Account/ }).click();
	await page.getByRole("menuitem", { name: "Admin" }).click();
	await expect(page.getByRole("heading", { name: "Admin" })).toBeVisible();
	await expect(page.getByRole("heading", { name: "Accounts" })).toBeVisible();

	const later = await signUp(browser, "Later");
	await later.page.goto("/");
	await expect(
		later.page.getByRole("heading", { name: "Projects" }),
	).toBeVisible();
	await later.page.getByRole("button", { name: /^Account/ }).click();
	await expect(
		later.page.getByRole("menuitem", { name: "Sign out" }),
	).toBeVisible();
	await expect(later.page.getByRole("menuitem", { name: "Admin" })).toHaveCount(
		0,
	);
	expect(
		(await send(later.context, "GET", "/api/admin/settings")).status(),
	).toBe(403);
});

test("invite-only sign-up refuses strangers and admits people with an invitation", async ({
	browser,
}) => {
	const admin = await signInAdmin(browser);
	const owner = await signUp(browser, "Owner");
	const projectId = await createProject(owner, "Closed set");

	try {
		await admin.page.goto("/admin");
		await admin.page.getByRole("radio", { name: /Invite only/ }).check();
		await admin.page.getByRole("button", { name: "Save settings" }).click();
		await expect(admin.page.getByText("Settings saved.").first()).toBeVisible();

		const stranger = await browser.newContext();
		const strangerPage = await stranger.newPage();
		await strangerPage.goto("/sign-up");
		await expect(
			strangerPage.getByText(/This Scene is invite only/),
		).toBeVisible();
		await expect(strangerPage.getByLabel("Password")).toHaveCount(0);
		const refused = await send(stranger, "POST", "/api/auth/sign-up/email", {
			name: "Stranger",
			email: uniqueEmail("stranger"),
			password: password(),
		});
		expect(refused.status()).toBe(403);

		// With an invitation link the same person can create an account and lands in the project.
		const token = await inviteToken(owner, projectId, "editor");
		await strangerPage.goto(`/invite/${token}`);
		await expect(
			strangerPage.getByText(/You have been invited to/),
		).toContainText("Closed set");
		await strangerPage.getByRole("link", { name: "Create an account" }).click();
		await strangerPage.getByLabel("Name").fill("Invited");
		await strangerPage.getByLabel("Email").fill(uniqueEmail("invited"));
		await strangerPage.getByLabel("Password").fill(password());
		await strangerPage.getByRole("button", { name: "Create account" }).click();
		await strangerPage
			.getByRole("button", { name: "Accept invitation" })
			.click();
		await expect(strangerPage).toHaveURL(new RegExp(`/p/${projectId}/script`));
		await expect(
			strangerPage.getByRole("heading", { name: "Closed set" }),
		).toBeVisible();
	} finally {
		const reopened = await send(admin.context, "PATCH", "/api/admin/settings", {
			signupMode: "open",
		});
		expect(reopened.status()).toBe(200);
	}
});

test("the admin issues a reset link and the user sets a new password with it", async ({
	browser,
}) => {
	const admin = await signInAdmin(browser);
	const forgetful = await signUp(browser, "Forgetful");

	await admin.page.goto("/admin");
	await admin.page
		.getByRole("button", { name: "Reset link for Forgetful" })
		.click();
	const link = await admin.page
		.getByLabel("Reset link", { exact: true })
		.inputValue();
	expect(link).toMatch(/\/reset\/[^/]+$/);

	const signedOut = await browser.newContext();
	const page = await signedOut.newPage();
	await page.goto(link);
	await expect(page.getByText(forgetful.email)).toBeVisible();
	const newPassword = `${password()}-new`;
	await page.getByLabel("New password").fill(newPassword);
	await page.getByRole("button", { name: "Set password" }).click();
	await expect(page.getByText("Your password has been changed.")).toBeVisible();

	await page
		.getByRole("link", { name: "Sign in with your new password" })
		.click();
	await page.getByLabel("Email").fill(forgetful.email);
	await page.getByLabel("Password").fill(password());
	await page.getByRole("button", { name: "Sign in" }).click();
	await expect(page.getByRole("alert")).toBeVisible();
	await page.getByLabel("Password").fill(newPassword);
	await page.getByRole("button", { name: "Sign in" }).click();
	await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();

	// The link works once.
	await page.goto(link);
	await expect(page.getByLabel("New password")).toHaveCount(0);
});
