import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { mockFetch, signedIn, signedOut } from "./helpers";
import { currentLocation, renderAt } from "./render";

const preview = { projectName: "Monsoon", role: "editor", email: null };

describe("invitation accept page", () => {
	it("says so when the link is unknown, used, or expired", async () => {
		mockFetch({
			...signedIn,
			"GET /api/invitations/gone": {
				status: 404,
				body: { error: { code: "not_found", message: "Not found" } },
			},
		});
		renderAt("/invite/gone");
		expect(
			await screen.findByText(/invitation link is not valid/i),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Accept invitation" }),
		).not.toBeInTheDocument();
	});

	it("sends a signed-out person through sign-up or sign-in and back", async () => {
		mockFetch({ ...signedOut, "GET /api/invitations/tok": { body: preview } });
		renderAt("/invite/tok");
		expect(await screen.findByText("Monsoon")).toBeInTheDocument();
		expect(screen.getByText(/as an editor/i)).toBeInTheDocument();
		expect(
			screen.getByRole("link", { name: "Create an account" }),
		).toHaveAttribute("href", "/sign-up?invite=tok&next=%2Finvite%2Ftok");
		expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
			"href",
			"/sign-in?next=%2Finvite%2Ftok",
		);
	});

	it("shows which account will join, then accepts and opens the project", async () => {
		const fetchMock = mockFetch({
			...signedIn,
			"GET /api/invitations/tok": { body: preview },
			"POST /api/invitations/tok/accept": { body: { projectId: "p1" } },
			"GET /api/projects/p1": {
				body: {
					project: {
						id: "p1",
						name: "Monsoon",
						format: "film",
						createdAt: "",
						updatedAt: "",
					},
					role: "editor",
				},
			},
		});
		renderAt("/invite/tok");
		expect(await screen.findByText(/asha@example.com/)).toBeInTheDocument();
		expect(screen.getByText(/You will join as/)).toBeInTheDocument();
		await userEvent
			.setup()
			.click(screen.getByRole("button", { name: "Accept invitation" }));
		await waitFor(() => expect(currentLocation()).toBe("/p/p1/script"));
		expect(
			fetchMock.mock.calls.some(([, init]) => init?.method === "POST"),
		).toBe(true);
	});

	it("warns when the invitation is for a different email and offers to switch account", async () => {
		mockFetch({
			...signedIn,
			"GET /api/invitations/tok": {
				body: { ...preview, email: "ben@example.com" },
			},
			"POST /api/auth/sign-out": { body: { success: true } },
		});
		renderAt("/invite/tok");
		expect(await screen.findByText(/ben@example.com/)).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Accept invitation" }),
		).toBeDisabled();
		expect(
			screen.getByRole("button", { name: "Use another account" }),
		).toBeInTheDocument();
	});

	it("matches the invitation email without regard to case", async () => {
		mockFetch({
			...signedIn,
			"GET /api/invitations/tok": {
				body: { ...preview, email: "Asha@Example.com" },
			},
		});
		renderAt("/invite/tok");
		expect(
			await screen.findByRole("button", { name: "Accept invitation" }),
		).toBeEnabled();
	});

	it("shows the error when accepting fails", async () => {
		mockFetch({
			...signedIn,
			"GET /api/invitations/tok": { body: preview },
			"POST /api/invitations/tok/accept": {
				status: 409,
				body: {
					error: {
						code: "conflict",
						message: "This invitation has already been used.",
					},
				},
			},
		});
		renderAt("/invite/tok");
		await userEvent
			.setup()
			.click(await screen.findByRole("button", { name: "Accept invitation" }));
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"This invitation has already been used.",
		);
	});
});
