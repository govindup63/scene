import { expect, test } from "@playwright/test";

test("the sign-in page loads", async ({ page }) => {
	await page.goto("/sign-in");
	await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
	await expect(page.getByLabel("Email")).toBeVisible();
});
