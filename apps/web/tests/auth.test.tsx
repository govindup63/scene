import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { mockFetch, openInstance, signedIn, signedOut } from "./helpers";
import { currentLocation, renderAt } from "./render";

describe("signed-in guard", () => {
	it("sends a signed-out person to sign in and remembers where they were going", async () => {
		mockFetch({ ...signedOut, ...openInstance });
		renderAt("/p/abc/script");
		expect(
			await screen.findByRole("heading", { name: "Sign in" }),
		).toBeInTheDocument();
		expect(currentLocation()).toBe("/sign-in?next=%2Fp%2Fabc%2Fscript");
	});

	it("returns them to that page after signing in", async () => {
		let session = false;
		const fetchMock = mockFetch({
			...openInstance,
			"GET /api/me": () =>
				session ? signedIn["GET /api/me"] : signedOut["GET /api/me"],
			"POST /api/auth/sign-in/email": () => {
				session = true;
				return { body: { user: { id: "u1" }, token: "t" } };
			},
			"GET /api/projects/abc": {
				body: {
					project: {
						id: "abc",
						name: "Monsoon",
						format: "film",
						createdAt: "",
						updatedAt: "",
					},
					role: "owner",
				},
			},
			"GET /api/projects": { body: { projects: [] } },
		});
		renderAt("/sign-in?next=%2Fp%2Fabc%2Fscript");
		const user = userEvent.setup();
		await user.type(await screen.findByLabelText("Email"), "asha@example.com");
		await user.type(screen.getByLabelText("Password"), "correct horse");
		await user.click(screen.getByRole("button", { name: "Sign in" }));
		await waitFor(() => expect(currentLocation()).toBe("/p/abc/script"));
		const signInCall = fetchMock.mock.calls.find(([input]) =>
			String(input).includes("/sign-in/email"),
		);
		expect(JSON.parse(String(signInCall?.[1]?.body))).toMatchObject({
			email: "asha@example.com",
			password: "correct horse",
		});
	});

	it("ignores a next value that points to another site", async () => {
		let session = false;
		mockFetch({
			...openInstance,
			"GET /api/me": () =>
				session ? signedIn["GET /api/me"] : signedOut["GET /api/me"],
			"POST /api/auth/sign-in/email": () => {
				session = true;
				return { body: { user: { id: "u1" } } };
			},
			"GET /api/projects": { body: { projects: [] } },
		});
		renderAt("/sign-in?next=%2F%2Fevil.example");
		const user = userEvent.setup();
		await user.type(await screen.findByLabelText("Email"), "asha@example.com");
		await user.type(screen.getByLabelText("Password"), "pw-long-enough");
		await user.click(screen.getByRole("button", { name: "Sign in" }));
		await waitFor(() => expect(currentLocation()).toBe("/"));
	});

	it("shows the server's message when sign-in fails", async () => {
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
		await user.type(await screen.findByLabelText("Email"), "asha@example.com");
		await user.type(screen.getByLabelText("Password"), "wrong-password");
		await user.click(screen.getByRole("button", { name: "Sign in" }));
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Invalid email or password",
		);
	});

	it("lets a signed-in person through", async () => {
		mockFetch({ ...signedIn, "GET /api/projects": { body: { projects: [] } } });
		renderAt("/");
		expect(
			await screen.findByRole("heading", { name: "Projects" }),
		).toBeInTheDocument();
	});

	it("shows not found at /admin for someone who is not an admin", async () => {
		mockFetch({ ...signedIn });
		renderAt("/admin");
		expect(
			await screen.findByRole("heading", { name: "Not found" }),
		).toBeInTheDocument();
	});
});

describe("sign up", () => {
	it("says the instance is invite only when there is no invitation", async () => {
		mockFetch({
			...signedOut,
			"GET /api/instance": {
				body: { signupMode: "invite_only", hasUsers: true, maxUploadBytes: 1 },
			},
		});
		renderAt("/sign-up");
		expect(await screen.findByText(/invite only/i)).toBeInTheDocument();
		expect(
			screen.queryByRole("button", { name: "Create account" }),
		).not.toBeInTheDocument();
	});

	it("sends the invitation token header and continues to next", async () => {
		let session = false;
		const fetchMock = mockFetch({
			"GET /api/instance": {
				body: { signupMode: "invite_only", hasUsers: true, maxUploadBytes: 1 },
			},
			"GET /api/me": () =>
				session ? signedIn["GET /api/me"] : signedOut["GET /api/me"],
			"POST /api/auth/sign-up/email": () => {
				session = true;
				return { body: { user: { id: "u1" }, token: "t" } };
			},
			"GET /api/invitations/tok": {
				body: { projectName: "Monsoon", role: "editor", email: null },
			},
		});
		renderAt("/sign-up?invite=tok&next=%2Finvite%2Ftok");
		const user = userEvent.setup();
		await user.type(await screen.findByLabelText("Name"), "Asha");
		await user.type(screen.getByLabelText("Email"), "asha@example.com");
		await user.type(screen.getByLabelText("Password"), "a-long-password");
		await user.click(screen.getByRole("button", { name: "Create account" }));
		await waitFor(() => expect(currentLocation()).toBe("/invite/tok"));
		const call = fetchMock.mock.calls.find(([input]) =>
			String(input).includes("/sign-up/email"),
		);
		expect(new Headers(call?.[1]?.headers).get("X-Scene-Invite")).toBe("tok");
	});

	it("tells the first person they will be the admin", async () => {
		mockFetch({
			...signedOut,
			"GET /api/instance": {
				body: { signupMode: "open", hasUsers: false, maxUploadBytes: 1 },
			},
		});
		renderAt("/sign-up");
		expect(await screen.findByText(/first account/i)).toBeInTheDocument();
	});
});

describe("reset password with a link", () => {
	it("shows the account and sets a new password", async () => {
		const fetchMock = mockFetch({
			...signedOut,
			...openInstance,
			"GET /api/password-reset/r1": { body: { email: "asha@example.com" } },
			"POST /api/password-reset/r1": { status: 204 },
		});
		renderAt("/reset/r1");
		expect(await screen.findByText(/asha@example.com/)).toBeInTheDocument();
		const user = userEvent.setup();
		await user.type(screen.getByLabelText("New password"), "another-long-one");
		await user.click(screen.getByRole("button", { name: "Set password" }));
		expect(
			await screen.findByText(/password has been changed/i),
		).toBeInTheDocument();
		const call = fetchMock.mock.calls.find(
			([, init]) => init?.method === "POST",
		);
		expect(JSON.parse(String(call?.[1]?.body))).toEqual({
			newPassword: "another-long-one",
		});
	});

	it("explains when the link is no longer valid", async () => {
		mockFetch({
			...signedOut,
			"GET /api/password-reset/old": {
				status: 404,
				body: { error: { code: "not_found", message: "Not found" } },
			},
		});
		renderAt("/reset/old");
		expect(await screen.findByText(/link is not valid/i)).toBeInTheDocument();
	});
});
