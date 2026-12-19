import type { Role } from "@scene/shared";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { mockFetch, openInstance, signedIn } from "./helpers";
import { currentLocation, renderAt } from "./render";

const monsoon = {
	id: "p1",
	name: "Monsoon",
	format: "film",
	createdAt: "2026-12-01T00:00:00Z",
	updatedAt: "2026-12-02T00:00:00Z",
};

function projectRoutes(role: Role, isAdmin = false) {
	return {
		...openInstance,
		"GET /api/me": {
			body: {
				user: {
					id: "u1",
					name: "Asha Rao",
					email: "asha@example.com",
					isAdmin,
				},
			},
		},
		"GET /api/projects/p1": { body: { project: monsoon, role } },
		"GET /api/projects/p1/boards": {
			body: { boards: [{ id: "b1", name: "Desk", position: 0 }] },
		},
		"GET /api/projects/p1/characters": { body: { characters: [] } },
		"GET /api/projects/p1/members": { body: { members: [] } },
		"GET /api/projects/p1/invitations": { body: { invitations: [] } },
	};
}

// Inside a project the bar is drawn again once the project has loaded, so wait for its name.
async function bar(project = false) {
	if (project) await screen.findByRole("heading", { name: "Monsoon" });
	return screen.findByRole("banner");
}

describe("the top bar", () => {
	it("is one 48 px bar on the surface colour", async () => {
		mockFetch({ ...signedIn, "GET /api/projects": { body: { projects: [] } } });
		renderAt("/");
		const header = await bar();
		expect(header).toHaveClass("h-12", "bg-surface");
		expect(screen.getAllByRole("banner")).toHaveLength(1);
	});

	it("reads Projects on the project list", async () => {
		mockFetch({ ...signedIn, "GET /api/projects": { body: { projects: [] } } });
		renderAt("/");
		const crumbs = within(await bar()).getByRole("navigation", {
			name: "Breadcrumb",
		});
		expect(crumbs).toHaveTextContent("Projects");
	});

	it("reads Projects / name inside a project, with Script and Desk as links in the middle", async () => {
		mockFetch(projectRoutes("owner"));
		renderAt("/p/p1/script");
		const header = await bar(true);
		const crumbs = within(header).getByRole("navigation", {
			name: "Breadcrumb",
		});
		expect(
			within(crumbs).getByRole("link", { name: "Projects" }),
		).toHaveAttribute("href", "/");
		expect(
			await within(crumbs).findByRole("heading", { name: "Monsoon" }),
		).toBeInTheDocument();
		const views = within(header).getByRole("navigation", { name: "Project" });
		expect(within(views).getByRole("link", { name: "Script" })).toHaveAttribute(
			"aria-current",
			"page",
		);
		await userEvent
			.setup()
			.click(within(views).getByRole("link", { name: "Desk" }));
		await waitFor(() => expect(currentLocation()).toMatch(/^\/p\/p1\/desk/));
	});

	it("opens a project menu from the name with rename, format, settings, and delete", async () => {
		mockFetch(projectRoutes("owner"));
		renderAt("/p/p1/script");
		const user = userEvent.setup();
		await user.click(await screen.findByRole("button", { name: "Monsoon" }));
		const menu = await screen.findByRole("menu");
		expect(
			within(menu)
				.getAllByRole("menuitem")
				.map((item) => item.textContent),
		).toEqual(["Rename…", "Format…", "Settings", "Delete project…"]);
		await user.click(within(menu).getByRole("menuitem", { name: "Settings" }));
		await waitFor(() => expect(currentLocation()).toBe("/p/p1/settings"));
	});

	it("renames the project from the menu", async () => {
		const fetchMock = mockFetch({
			...projectRoutes("editor"),
			"PATCH /api/projects/p1": {
				body: { project: { ...monsoon, name: "Monsoon Wedding" } },
			},
		});
		renderAt("/p/p1/script");
		const user = userEvent.setup();
		await user.click(await screen.findByRole("button", { name: "Monsoon" }));
		const menu = await screen.findByRole("menu");
		expect(
			within(menu).queryByRole("menuitem", { name: "Delete project…" }),
		).not.toBeInTheDocument();
		await user.click(within(menu).getByRole("menuitem", { name: "Rename…" }));
		const dialog = await screen.findByRole("dialog", {
			name: "Rename project",
		});
		const name = within(dialog).getByLabelText("Project name");
		await user.clear(name);
		await user.type(name, "Monsoon Wedding");
		await user.click(within(dialog).getByRole("button", { name: "Save" }));
		await waitFor(() => {
			const call = fetchMock.mock.calls.find(
				([, init]) => init?.method === "PATCH",
			);
			expect(JSON.parse(String(call?.[1]?.body))).toEqual({
				name: "Monsoon Wedding",
				format: "film",
			});
		});
	});

	it("asks the owner to type the name before deleting from the menu", async () => {
		mockFetch(projectRoutes("owner"));
		renderAt("/p/p1/script");
		const user = userEvent.setup();
		await user.click(await screen.findByRole("button", { name: "Monsoon" }));
		await user.click(
			await screen.findByRole("menuitem", { name: "Delete project…" }),
		);
		const dialog = await screen.findByRole("dialog", {
			name: /Delete Monsoon/,
		});
		expect(
			within(dialog).getByRole("button", { name: "Delete forever" }),
		).toBeDisabled();
	});

	it("shows a viewer the name without a menu, marked read only", async () => {
		mockFetch(projectRoutes("viewer"));
		renderAt("/p/p1/script");
		const header = await bar(true);
		expect(
			await within(header).findByRole("heading", { name: "Monsoon" }),
		).toBeInTheDocument();
		expect(
			within(header).queryByRole("button", { name: "Monsoon" }),
		).not.toBeInTheDocument();
		expect(within(header).getByText("Read only")).toBeInTheDocument();
	});

	it("has Share, Export, the theme switch, and the account menu on the right, on Script and on Desk", async () => {
		mockFetch(projectRoutes("owner"));
		renderAt("/p/p1/script");
		const header = await bar(true);
		const expected = async () => {
			expect(
				await within(header).findByRole("button", { name: "Share" }),
			).toBeInTheDocument();
			expect(
				within(header).getByRole("button", { name: "Export" }),
			).toBeInTheDocument();
			expect(
				within(header).getByRole("radiogroup", { name: "Theme" }),
			).toBeInTheDocument();
			expect(
				within(header).getByRole("button", { name: "Account: Asha Rao" }),
			).toBeInTheDocument();
		};
		await expected();
		await userEvent
			.setup()
			.click(within(header).getByRole("link", { name: "Desk" }));
		await waitFor(() => expect(currentLocation()).toMatch(/^\/p\/p1\/desk/));
		await expected();
	});

	it("opens the members dialog from Share", async () => {
		mockFetch(projectRoutes("owner"));
		renderAt("/p/p1/desk");
		await userEvent
			.setup()
			.click(await screen.findByRole("button", { name: "Share" }));
		expect(
			await screen.findByRole("dialog", { name: "Members" }),
		).toBeInTheDocument();
	});

	it("offers the same export items on the Desk as on the Page", async () => {
		mockFetch(projectRoutes("owner"));
		renderAt("/p/p1/desk");
		await userEvent
			.setup()
			.click(await screen.findByRole("button", { name: "Export" }));
		const menu = await screen.findByRole("menu");
		expect(
			within(menu)
				.getAllByRole("menuitem")
				.map((item) => item.textContent),
		).toEqual([
			"Export PDF",
			"Export Fountain",
			"Import Fountain…",
			"Download project archive",
		]);
	});

	it("keeps Admin and sign out in the account menu", async () => {
		mockFetch({
			...projectRoutes("owner", true),
			"GET /api/projects": { body: { projects: [] } },
		});
		renderAt("/");
		const user = userEvent.setup();
		await user.click(
			await screen.findByRole("button", { name: "Account: Asha Rao" }),
		);
		const menu = await screen.findByRole("menu");
		expect(menu).toHaveTextContent("asha@example.com");
		expect(
			within(menu).getByRole("menuitem", { name: "Sign out" }),
		).toBeInTheDocument();
		await user.click(within(menu).getByRole("menuitem", { name: "Admin" }));
		await waitFor(() => expect(currentLocation()).toBe("/admin"));
	});

	it("has no Admin item for other people", async () => {
		mockFetch({ ...signedIn, "GET /api/projects": { body: { projects: [] } } });
		renderAt("/");
		await userEvent
			.setup()
			.click(await screen.findByRole("button", { name: "Account: Asha" }));
		const menu = await screen.findByRole("menu");
		expect(
			within(menu).queryByRole("menuitem", { name: "Admin" }),
		).not.toBeInTheDocument();
	});
});
