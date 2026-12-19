import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { hang, mockFetch, openInstance, signedIn, signedOut } from "./helpers";
import { renderAt } from "./render";

const notFound = {
	status: 404,
	body: { error: { code: "not_found", message: "Not found" } },
};

function sheet() {
	return screen.getByRole("main");
}

describe("the sign-in sheet", () => {
	it("sets its heading as a scene heading in the script face, named plainly", async () => {
		mockFetch({ ...signedOut, ...openInstance });
		renderAt("/sign-in");
		const heading = await screen.findByRole("heading", {
			level: 1,
			name: "Sign in",
		});
		expect(heading).toHaveTextContent("INT. SCENE - SIGN IN");
		expect(heading).toHaveClass("font-script");
		expect(screen.getByRole("radiogroup", { name: "Theme" })).toBeVisible();
		expect(screen.getByRole("link", { name: "Scene" })).toBeInTheDocument();
	});

	it("shows a failed sign-in as the password field's error", async () => {
		mockFetch({
			...signedOut,
			...openInstance,
			"POST /api/auth/sign-in/email": {
				status: 401,
				body: {
					code: "INVALID_EMAIL_OR_PASSWORD",
					message: "Invalid email or password",
				},
			},
		});
		renderAt("/sign-in");
		const user = userEvent.setup();
		await user.type(await screen.findByLabelText("Email"), "a@example.com");
		await user.type(screen.getByLabelText("Password"), "wrong-password");
		await user.click(screen.getByRole("button", { name: "Sign in" }));
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Invalid email or password",
		);
		expect(screen.getByLabelText("Password")).toHaveAttribute(
			"aria-invalid",
			"true",
		);
		expect(screen.getByLabelText("Password")).toHaveAccessibleDescription(
			"Invalid email or password",
		);
	});

	it("says when no one has an account yet", async () => {
		mockFetch({
			...signedOut,
			"GET /api/instance": {
				body: { signupMode: "open", hasUsers: false, maxUploadBytes: 1 },
			},
		});
		renderAt("/sign-in");
		const note = await screen.findByRole("note");
		expect(note).toHaveTextContent(/No one has an account here yet/);
		expect(
			within(note).getByRole("link", { name: "Create the first account" }),
		).toHaveAttribute("href", "/sign-up");
	});
});

describe("the other sheets", () => {
	it("names the sign-up heading plainly", async () => {
		mockFetch({ ...signedOut, ...openInstance });
		renderAt("/sign-up");
		const heading = await screen.findByRole("heading", {
			level: 1,
			name: "Create an account",
		});
		expect(heading).toHaveClass("font-script");
	});

	it("explains invite-only as a note with a way back to sign in", async () => {
		mockFetch({
			...signedOut,
			"GET /api/instance": {
				body: { signupMode: "invite_only", hasUsers: true, maxUploadBytes: 1 },
			},
		});
		renderAt("/sign-up");
		const note = await screen.findByRole("note");
		expect(note).toHaveTextContent(/invite only/i);
		expect(
			within(sheet()).getByRole("link", { name: "Sign in instead" }),
		).toBeInTheDocument();
	});

	it("explains a reset link that has expired or been used", async () => {
		mockFetch({ ...signedOut, "GET /api/password-reset/old": notFound });
		renderAt("/reset/old");
		expect(
			await screen.findByRole("heading", { level: 1, name: "Reset password" }),
		).toBeInTheDocument();
		expect(await screen.findByRole("note")).toHaveTextContent(
			/expired or already been used/,
		);
	});

	it("explains an invitation that is used, revoked, or expired", async () => {
		mockFetch({ ...signedOut, "GET /api/invitations/gone": notFound });
		renderAt("/invite/gone");
		expect(
			await screen.findByRole("heading", { level: 1, name: "Invitation" }),
		).toBeInTheDocument();
		expect(await screen.findByRole("note")).toHaveTextContent(
			/expired, been revoked, or already been used/,
		);
	});

	it("warns when the invitation is for another account", async () => {
		mockFetch({
			...signedIn,
			"GET /api/invitations/tok": {
				body: {
					projectName: "Monsoon",
					role: "viewer",
					email: "ben@example.com",
				},
			},
		});
		renderAt("/invite/tok");
		const note = await screen.findByRole("note");
		expect(note).toHaveTextContent(/This invitation is for ben@example.com/);
		expect(
			screen.getByRole("button", { name: "Accept invitation" }),
		).toBeDisabled();
	});

	it("draws a still sheet while it loads", async () => {
		mockFetch({ ...signedOut });
		hang("/api/password-reset/slow");
		renderAt("/reset/slow");
		expect(
			await screen.findByRole("status", { name: "Loading" }),
		).toBeInTheDocument();
		expect(screen.queryByText(/Loading…/)).not.toBeInTheDocument();
	});
});
