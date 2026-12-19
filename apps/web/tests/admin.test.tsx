import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { hang, mockFetch } from "./helpers";
import { renderAt } from "./render";

const admin = {
	"GET /api/me": {
		body: {
			user: {
				id: "u1",
				name: "Asha",
				email: "asha@example.com",
				isAdmin: true,
			},
		},
	},
	"GET /api/admin/settings": {
		body: { signupMode: "open", maxUploadBytes: 52428800 },
	},
	"GET /api/admin/users": {
		body: {
			users: [
				{
					id: "u1",
					name: "Asha",
					email: "asha@example.com",
					isAdmin: true,
					disabled: false,
					createdAt: "2026-12-01T00:00:00Z",
				},
				{
					id: "u2",
					name: "Ben",
					email: "ben@example.com",
					isAdmin: false,
					disabled: false,
					createdAt: "2026-12-02T00:00:00Z",
				},
				{
					id: "u3",
					name: "Chitra",
					email: "chitra@example.com",
					isAdmin: false,
					disabled: true,
					createdAt: "2026-12-03T00:00:00Z",
				},
			],
		},
	},
};

function bodyOf(
	fetchMock: ReturnType<typeof mockFetch>,
	method: string,
	path: string,
) {
	const call = fetchMock.mock.calls.find(
		([input, init]) => init?.method === method && String(input) === path,
	);
	return call ? JSON.parse(String(call[1]?.body)) : undefined;
}

describe("admin area", () => {
	it("saves sign-up mode and the upload limit in megabytes", async () => {
		const fetchMock = mockFetch({
			...admin,
			"PATCH /api/admin/settings": {
				body: { signupMode: "invite_only", maxUploadBytes: 10485760 },
			},
		});
		renderAt("/admin");
		const user = userEvent.setup();
		await user.click(await screen.findByRole("radio", { name: /Invite only/ }));
		const limit = screen.getByLabelText(/Maximum upload size/);
		expect(limit).toHaveValue(50);
		await user.clear(limit);
		await user.type(limit, "10");
		await user.click(screen.getByRole("button", { name: "Save settings" }));
		await waitFor(() =>
			expect(bodyOf(fetchMock, "PATCH", "/api/admin/settings")).toEqual({
				signupMode: "invite_only",
				maxUploadBytes: 10485760,
			}),
		);
	});

	it("disables and enables accounts, but not your own", async () => {
		const fetchMock = mockFetch({
			...admin,
			"PATCH /api/admin/users/u2": { body: { id: "u2", disabled: true } },
			"PATCH /api/admin/users/u3": { body: { id: "u3", disabled: false } },
		});
		renderAt("/admin");
		const user = userEvent.setup();
		const table = await screen.findByRole("table", { name: "Accounts" });
		await within(table).findByText("ben@example.com");
		expect(
			within(table).queryByRole("button", { name: "Disable Asha" }),
		).not.toBeInTheDocument();
		await user.click(
			within(table).getByRole("button", { name: "Disable Ben" }),
		);
		await user.click(
			within(table).getByRole("button", { name: "Enable Chitra" }),
		);
		await waitFor(() => {
			expect(bodyOf(fetchMock, "PATCH", "/api/admin/users/u2")).toEqual({
				disabled: true,
			});
			expect(bodyOf(fetchMock, "PATCH", "/api/admin/users/u3")).toEqual({
				disabled: false,
			});
		});
	});

	it("issues a reset link to copy", async () => {
		mockFetch({
			...admin,
			"POST /api/admin/users/u2/reset-link": {
				body: { url: "/reset/abc", expiresAt: "2026-12-19T00:00:00Z" },
			},
		});
		renderAt("/admin");
		const user = userEvent.setup();
		await user.click(
			await screen.findByRole("button", { name: "Reset link for Ben" }),
		);
		const dialog = await screen.findByRole("dialog", {
			name: /Reset link for Ben/,
		});
		expect(within(dialog).getByLabelText("Reset link")).toHaveValue(
			`${window.location.origin}/reset/abc`,
		);
	});

	it("lists accounts in a table with role, status, and when they were created", async () => {
		mockFetch(admin);
		renderAt("/admin");
		const table = await screen.findByRole("table", { name: "Accounts" });
		await within(table).findByText("ben@example.com");
		expect(
			within(table)
				.getAllByRole("columnheader")
				.map((cell) => cell.textContent),
		).toEqual(["Name", "Email", "Role", "Status", "Created", "Actions"]);
		const chitra = within(table).getByRole("row", { name: /Chitra/ });
		expect(chitra).toHaveTextContent("Member");
		expect(chitra).toHaveTextContent("Disabled");
		expect(within(table).getByRole("row", { name: /Asha/ })).toHaveTextContent(
			"Admin",
		);
	});

	it("shows still rows while accounts load, not loading text", async () => {
		mockFetch(admin);
		hang("/api/admin/users");
		renderAt("/admin");
		expect(
			await screen.findByRole("status", { name: "Loading accounts" }),
		).toBeInTheDocument();
		expect(screen.queryByText(/Loading…/)).not.toBeInTheDocument();
	});

	it("confirms a copied link", async () => {
		mockFetch({
			...admin,
			"POST /api/admin/users/u2/reset-link": {
				body: { url: "/reset/abc", expiresAt: "2026-12-19T00:00:00Z" },
			},
		});
		renderAt("/admin");
		const user = userEvent.setup();
		await user.click(
			await screen.findByRole("button", { name: "Reset link for Ben" }),
		);
		const dialog = await screen.findByRole("dialog", {
			name: /Reset link for Ben/,
		});
		await user.click(within(dialog).getByRole("button", { name: "Copy link" }));
		expect(await screen.findAllByText("Reset link copied.")).not.toHaveLength(
			0,
		);
	});
});
