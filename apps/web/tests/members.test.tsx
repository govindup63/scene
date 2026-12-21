import type { Role } from "@scene/shared";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { hang, mockFetch, signedIn } from "./helpers";
import { currentLocation, renderAt } from "./render";

const monsoon = {
	id: "p1",
	name: "Monsoon",
	format: "film",
	createdAt: "",
	updatedAt: "",
};

const members = [
	{ userId: "u1", name: "Asha", email: "asha@example.com", role: "owner" },
	{ userId: "u2", name: "Ben", email: "ben@example.com", role: "editor" },
	{ userId: "u3", name: "Chitra", email: "chitra@example.com", role: "viewer" },
];

function routes(myRole: Role) {
	const list = members.map((m) =>
		m.userId === "u1" ? { ...m, role: myRole } : m,
	);
	return {
		...signedIn,
		"GET /api/projects/p1": { body: { project: monsoon, role: myRole } },
		"GET /api/projects/p1/members": { body: { members: list } },
		"GET /api/projects/p1/invitations": {
			body: {
				invitations: [
					{
						id: "i1",
						email: "dev@example.com",
						role: "viewer",
						expiresAt: "2026-12-25T00:00:00Z",
					},
					{
						id: "i2",
						email: null,
						role: "editor",
						expiresAt: "2026-12-25T00:00:00Z",
					},
				],
			},
		},
	};
}

async function openMembers() {
	const user = userEvent.setup();
	await user.click(await screen.findByRole("button", { name: "Share" }));
	const dialog = await screen.findByRole("dialog", { name: "Members" });
	await within(dialog).findByText("Ben");
	return { user, dialog };
}

describe("members panel", () => {
	it("lists every member with their role", async () => {
		mockFetch(routes("viewer"));
		renderAt("/p/p1/script");
		const { dialog } = await openMembers();
		const rows = within(dialog).getAllByRole("listitem");
		expect(rows).toHaveLength(3);
		expect(within(dialog).getByText("chitra@example.com")).toBeInTheDocument();
		expect(rows[2]).toHaveTextContent(/viewer/i);
	});

	it("gives an owner role changes, removal, invitations, and revoke", async () => {
		const fetchMock = mockFetch({
			...routes("owner"),
			"PATCH /api/projects/p1/members/u2": {
				body: { member: { ...members[1], role: "viewer" } },
			},
			"DELETE /api/projects/p1/members/u3": { status: 204 },
			"DELETE /api/projects/p1/invitations/i1": { status: 204 },
		});
		renderAt("/p/p1/script");
		const { user, dialog } = await openMembers();
		expect(
			within(dialog).getByRole("button", { name: "Invite people" }),
		).toBeInTheDocument();

		const ben = within(dialog).getByRole("button", { name: "Role for Ben" });
		expect(ben).toHaveTextContent("Editor");
		// The app's own menu, not the system's dropdown.
		expect(within(dialog).queryByRole("combobox")).not.toBeInTheDocument();
		await user.click(ben);
		const roles = await screen.findByRole("menu");
		expect(
			within(roles)
				.getAllByRole("menuitemradio")
				.map((item) => [item.textContent, item.getAttribute("aria-checked")]),
		).toEqual([
			["Owner", "false"],
			["Editor", "true"],
			["Viewer", "false"],
		]);
		await user.click(
			within(roles).getByRole("menuitemradio", { name: "Viewer" }),
		);
		await user.click(
			within(dialog).getByRole("button", { name: "Remove Chitra" }),
		);
		await user.click(await screen.findByRole("button", { name: "Remove" }));

		const pending = await within(dialog).findByRole("region", {
			name: "Pending invitations",
		});
		expect(within(pending).getByText("dev@example.com")).toBeInTheDocument();
		expect(
			within(pending).getByText(/Anyone with the link/),
		).toBeInTheDocument();
		await user.click(
			within(pending).getByRole("button", {
				name: "Revoke invitation for dev@example.com",
			}),
		);

		await waitFor(() => {
			const calls = fetchMock.mock.calls.map(
				([input, init]) => `${init?.method ?? "GET"} ${String(input)}`,
			);
			expect(calls).toContain("PATCH /api/projects/p1/members/u2");
			expect(calls).toContain("DELETE /api/projects/p1/members/u3");
			expect(calls).toContain("DELETE /api/projects/p1/invitations/i1");
		});
	});

	it("shows the conflict message when the last owner tries to demote themselves", async () => {
		mockFetch({
			...routes("owner"),
			"PATCH /api/projects/p1/members/u1": {
				status: 409,
				body: {
					error: {
						code: "conflict",
						message: "A project needs at least one owner.",
					},
				},
			},
		});
		renderAt("/p/p1/script");
		const { user, dialog } = await openMembers();
		await user.click(
			within(dialog).getByRole("button", { name: "Role for Asha (you)" }),
		);
		await user.click(
			await screen.findByRole("menuitemradio", { name: "Editor" }),
		);
		expect(
			await screen.findByText("A project needs at least one owner."),
		).toBeInTheDocument();
	});

	for (const role of ["editor", "viewer"] as const) {
		it(`hides owner controls from an ${role} and lets them leave`, async () => {
			mockFetch({
				...routes(role),
				"DELETE /api/projects/p1/members/u1": { status: 204 },
				"GET /api/projects": { body: { projects: [] } },
			});
			renderAt("/p/p1/script");
			const { user, dialog } = await openMembers();
			expect(
				within(dialog).queryByRole("button", { name: /^Role for/ }),
			).not.toBeInTheDocument();
			expect(
				within(dialog).queryByRole("button", { name: /^Remove/ }),
			).not.toBeInTheDocument();
			expect(
				within(dialog).queryByRole("button", { name: "Invite people" }),
			).not.toBeInTheDocument();
			expect(
				within(dialog).queryByRole("region", { name: "Pending invitations" }),
			).not.toBeInTheDocument();
			await user.click(
				within(dialog).getByRole("button", { name: "Leave project" }),
			);
			await user.click(await screen.findByRole("button", { name: "Leave" }));
			await waitFor(() => expect(currentLocation()).toBe("/"));
		});
	}
});

describe("invite dialog", () => {
	it("creates a link the owner can copy", async () => {
		const fetchMock = mockFetch({
			...routes("owner"),
			"POST /api/projects/p1/invitations": {
				status: 201,
				body: {
					invitation: {
						id: "i3",
						email: "eve@example.com",
						role: "editor",
						expiresAt: "",
					},
					url: "/invite/secret-token",
				},
			},
		});
		renderAt("/p/p1/script");
		const { user, dialog } = await openMembers();
		// user-event installs its own clipboard in setup(), so spy after that.
		const writeText = vi.spyOn(navigator.clipboard, "writeText");
		await user.click(
			within(dialog).getByRole("button", { name: "Invite people" }),
		);
		const invite = await screen.findByRole("dialog", { name: "Invite people" });
		await user.type(within(invite).getByLabelText(/Email/), "eve@example.com");
		const role = within(invite).getByRole("group", { name: "Role" });
		expect(within(role).getByRole("radio", { name: /Viewer/ })).toBeChecked();
		await user.click(within(role).getByRole("radio", { name: /Editor/ }));
		await user.click(
			within(invite).getByRole("button", { name: "Create link" }),
		);
		const link = await within(invite).findByLabelText("Invitation link");
		expect(link).toHaveValue(`${window.location.origin}/invite/secret-token`);
		await user.click(within(invite).getByRole("button", { name: "Copy link" }));
		expect(writeText).toHaveBeenCalledWith(
			`${window.location.origin}/invite/secret-token`,
		);
		const call = fetchMock.mock.calls.find(
			([, init]) => init?.method === "POST",
		);
		expect(JSON.parse(String(call?.[1]?.body))).toEqual({
			email: "eve@example.com",
			role: "editor",
		});
	});

	it("leaves out an empty email so anyone with the link can join", async () => {
		const fetchMock = mockFetch({
			...routes("owner"),
			"POST /api/projects/p1/invitations": {
				status: 201,
				body: {
					invitation: { id: "i3", email: null, role: "viewer", expiresAt: "" },
					url: "/invite/t",
				},
			},
		});
		renderAt("/p/p1/script");
		const { user, dialog } = await openMembers();
		await user.click(
			within(dialog).getByRole("button", { name: "Invite people" }),
		);
		const invite = await screen.findByRole("dialog", { name: "Invite people" });
		await user.click(
			within(invite).getByRole("button", { name: "Create link" }),
		);
		await within(invite).findByLabelText("Invitation link");
		const call = fetchMock.mock.calls.find(
			([, init]) => init?.method === "POST",
		);
		expect(JSON.parse(String(call?.[1]?.body))).toEqual({ role: "viewer" });
	});

	it("shows still rows while members load", async () => {
		mockFetch(routes("owner"));
		hang("/api/projects/p1/members");
		renderAt("/p/p1/script");
		const user = userEvent.setup();
		await user.click(await screen.findByRole("button", { name: "Share" }));
		const dialog = await screen.findByRole("dialog", { name: "Members" });
		expect(
			await within(dialog).findByRole("status", { name: "Loading members" }),
		).toBeInTheDocument();
		expect(within(dialog).queryByText(/Loading…/)).not.toBeInTheDocument();
	});

	it("draws an avatar for every member", async () => {
		mockFetch(routes("owner"));
		renderAt("/p/p1/script");
		const { dialog } = await openMembers();
		for (const name of ["Asha", "Ben", "Chitra"])
			expect(within(dialog).getByRole("img", { name })).toBeInTheDocument();
	});
});
