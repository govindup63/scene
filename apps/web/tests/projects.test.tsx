import type { Role } from "@scene/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import {
	ProjectProvider,
	useProject,
} from "../src/features/projects/ProjectContext";
import { hang, mockFetch, signedIn } from "./helpers";
import { currentLocation, renderAt } from "./render";

const monsoon = {
	id: "p1",
	name: "Monsoon",
	format: "film",
	createdAt: "2026-12-01T00:00:00Z",
	updatedAt: "2026-12-02T00:00:00Z",
};

function projectRoutes(role: Role) {
	return {
		...signedIn,
		"GET /api/projects/p1": { body: { project: monsoon, role } },
	};
}

describe("project list and create", () => {
	it("lists projects with their format and role", async () => {
		mockFetch({
			...signedIn,
			"GET /api/projects": {
				body: {
					projects: [
						{
							id: "p1",
							name: "Monsoon",
							format: "film",
							role: "owner",
							updatedAt: monsoon.updatedAt,
						},
						{
							id: "p2",
							name: "Radio Hour",
							format: "audio",
							role: "viewer",
							updatedAt: monsoon.updatedAt,
						},
					],
				},
			},
		});
		renderAt("/");
		const link = await screen.findByRole("link", { name: /Monsoon/ });
		expect(link).toHaveAttribute("href", "/p/p1/script");
		expect(screen.getByRole("link", { name: /Radio Hour/ })).toHaveTextContent(
			/Audio drama/,
		);
		expect(screen.getByRole("link", { name: /Radio Hour/ })).toHaveTextContent(
			/viewer/i,
		);
	});

	it("says when each project was last edited, with the exact time on hover", async () => {
		const updatedAt = new Date(Date.now() - 12 * 60_000).toISOString();
		mockFetch({
			...signedIn,
			"GET /api/projects": {
				body: {
					projects: [
						{
							id: "p1",
							name: "Monsoon",
							format: "tv",
							role: "owner",
							updatedAt,
						},
					],
				},
			},
		});
		renderAt("/");
		const link = await screen.findByRole("link", { name: /Monsoon/ });
		const time = within(link).getByText("12 minutes ago");
		expect(time.tagName).toBe("TIME");
		expect(time).toHaveAttribute("dateTime", updatedAt);
		await userEvent.setup().hover(time);
		expect(
			await screen.findByRole("tooltip", { name: /\d{4}/ }),
		).toBeInTheDocument();
		expect(within(link).getByText("Monsoon")).toHaveClass("text-strong");
		expect(screen.getAllByRole("button", { name: "New project" })).toHaveLength(
			1,
		);
	});

	it("shows still rows while the list loads, not loading text", async () => {
		mockFetch(signedIn);
		hang("/api/projects");
		renderAt("/");
		const status = await screen.findByRole("status", {
			name: "Loading projects",
		});
		expect(
			status.querySelectorAll("[aria-hidden='true']").length,
		).toBeGreaterThan(2);
		expect(screen.queryByText(/Loading…/)).not.toBeInTheDocument();
	});

	it("offers one action on a first visit", async () => {
		mockFetch({ ...signedIn, "GET /api/projects": { body: { projects: [] } } });
		renderAt("/");
		expect(await screen.findByText(/first script/i)).toBeInTheDocument();
		expect(screen.getAllByRole("button", { name: "New project" })).toHaveLength(
			1,
		);
	});

	it("creates a project with a name and format, then opens it", async () => {
		const fetchMock = mockFetch({
			...signedIn,
			"GET /api/projects": { body: { projects: [] } },
			"POST /api/projects": {
				status: 201,
				body: {
					project: {
						...monsoon,
						id: "new1",
						name: "The House",
						format: "stage",
					},
				},
			},
			"GET /api/projects/new1": {
				body: {
					project: {
						...monsoon,
						id: "new1",
						name: "The House",
						format: "stage",
					},
					role: "owner",
				},
			},
		});
		renderAt("/");
		const user = userEvent.setup();
		await user.click(
			await screen.findByRole("button", { name: "New project" }),
		);
		const dialog = await screen.findByRole("dialog", { name: "New project" });
		const submit = within(dialog).getByRole("button", {
			name: "Create project",
		});
		expect(submit).toBeDisabled();
		await user.type(within(dialog).getByLabelText("Name"), "  The House ");
		await user.click(within(dialog).getByRole("radio", { name: /Stage play/ }));
		await user.click(submit);
		await waitFor(() => expect(currentLocation()).toBe("/p/new1/script"));
		const call = fetchMock.mock.calls.find(
			([, init]) => init?.method === "POST",
		);
		expect(JSON.parse(String(call?.[1]?.body))).toEqual({
			name: "The House",
			format: "stage",
		});
	});

	it("defaults to film and offers all four formats", async () => {
		mockFetch({ ...signedIn, "GET /api/projects": { body: { projects: [] } } });
		renderAt("/");
		const user = userEvent.setup();
		await user.click(
			await screen.findByRole("button", { name: "New project" }),
		);
		const dialog = await screen.findByRole("dialog");
		const radios = within(dialog).getAllByRole("radio");
		expect(radios.map((r) => r.getAttribute("value"))).toEqual([
			"film",
			"tv",
			"stage",
			"audio",
		]);
		expect(within(dialog).getByRole("radio", { name: /Film/ })).toBeChecked();
	});

	it("shows the server's error when creating fails", async () => {
		mockFetch({
			...signedIn,
			"GET /api/projects": { body: { projects: [] } },
			"POST /api/projects": {
				status: 400,
				body: {
					error: { code: "invalid_request", message: "Name is too long" },
				},
			},
		});
		renderAt("/");
		const user = userEvent.setup();
		await user.click(
			await screen.findByRole("button", { name: "New project" }),
		);
		await user.type(await screen.findByLabelText("Name"), "x");
		await user.click(screen.getByRole("button", { name: "Create project" }));
		expect(await screen.findByRole("alert")).toHaveTextContent(
			"Name is too long",
		);
	});
});

describe("project layout", () => {
	it("shows the name, the Script and Desk tabs, and opens the Page", async () => {
		mockFetch(projectRoutes("owner"));
		renderAt("/p/p1");
		expect(
			await screen.findByRole("heading", { name: "Monsoon" }),
		).toBeInTheDocument();
		await waitFor(() => expect(currentLocation()).toBe("/p/p1/script"));
		expect(screen.getByRole("link", { name: "Script" })).toHaveAttribute(
			"aria-current",
			"page",
		);
		// The script opens behind a still sheet in its shape, not loading text.
		const opening = screen.getByRole("status", { name: "Opening the script" });
		expect(
			opening.querySelectorAll("[aria-hidden='true']").length,
		).toBeGreaterThan(2);
		expect(screen.queryByText(/…/)).not.toBeInTheDocument();
		await userEvent.setup().click(screen.getByRole("link", { name: "Desk" }));
		await waitFor(() => expect(currentLocation()).toBe("/p/p1/desk"));
	});

	it("shows still shapes while the Desk and a board open, not loading text", async () => {
		mockFetch({
			...projectRoutes("owner"),
			"GET /api/projects/p1/boards": {
				body: { boards: [{ id: "b1", name: "Desk", position: 0 }] },
			},
		});
		hang("/api/projects/p1/boards");
		renderAt("/p/p1/desk/b1");
		expect(
			await screen.findByRole("status", { name: "Opening the Desk" }),
		).toBeInTheDocument();
		expect(screen.queryByText(/Loading…/)).not.toBeInTheDocument();
	});

	it("shows a still board while its document opens", async () => {
		mockFetch({
			...projectRoutes("owner"),
			"GET /api/projects/p1/boards": {
				body: { boards: [{ id: "b1", name: "Desk", position: 0 }] },
			},
		});
		renderAt("/p/p1/desk/b1");
		expect(
			await screen.findByRole("status", { name: "Opening board" }),
		).toBeInTheDocument();
		expect(screen.queryByText("Opening board…")).not.toBeInTheDocument();
	});

	it("marks a viewer's project as read only", async () => {
		mockFetch(projectRoutes("viewer"));
		renderAt("/p/p1/script");
		expect(await screen.findByText("Read only")).toBeInTheDocument();
		expect(
			screen.queryByRole("link", { name: "Settings" }),
		).not.toBeInTheDocument();
	});

	it("shows the same not-found page for a project the caller cannot see", async () => {
		mockFetch({
			...signedIn,
			"GET /api/projects/secret": {
				status: 404,
				body: { error: { code: "not_found", message: "Not found" } },
			},
		});
		const { unmount } = renderAt("/p/secret/script");
		const heading = await screen.findByRole("heading", { name: "Not found" });
		const projectText = heading.parentElement?.textContent;
		unmount();
		renderAt("/no/such/page");
		const other = await screen.findByRole("heading", { name: "Not found" });
		expect(other.parentElement?.textContent).toBe(projectText);
	});
});

describe("project settings", () => {
	it("renames the project", async () => {
		const fetchMock = mockFetch({
			...projectRoutes("editor"),
			"PATCH /api/projects/p1": {
				body: { project: { ...monsoon, name: "Monsoon Wedding" } },
			},
		});
		renderAt("/p/p1/settings");
		const user = userEvent.setup();
		const name = await screen.findByLabelText("Project name");
		await user.clear(name);
		await user.type(name, "Monsoon Wedding");
		await user.click(screen.getByRole("button", { name: "Save" }));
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

	it("hides delete from editors", async () => {
		mockFetch(projectRoutes("editor"));
		renderAt("/p/p1/settings");
		await screen.findByLabelText("Project name");
		expect(
			screen.queryByRole("button", { name: "Delete project" }),
		).not.toBeInTheDocument();
	});

	it("deletes only after the owner types the project name", async () => {
		const fetchMock = mockFetch({
			...projectRoutes("owner"),
			"DELETE /api/projects/p1": { status: 204 },
			"GET /api/projects": { body: { projects: [] } },
		});
		renderAt("/p/p1/settings");
		const user = userEvent.setup();
		await user.click(
			await screen.findByRole("button", { name: "Delete project" }),
		);
		const dialog = await screen.findByRole("dialog", {
			name: /Delete Monsoon/,
		});
		const confirm = within(dialog).getByRole("button", {
			name: "Delete forever",
		});
		expect(confirm).toBeDisabled();
		await user.type(
			within(dialog).getByLabelText(/Type Monsoon to confirm/),
			"Monsoo",
		);
		expect(confirm).toBeDisabled();
		await user.type(
			within(dialog).getByLabelText(/Type Monsoon to confirm/),
			"n",
		);
		await user.click(confirm);
		await waitFor(() => expect(currentLocation()).toBe("/"));
		const call = fetchMock.mock.calls.find(
			([, init]) => init?.method === "DELETE",
		);
		expect(JSON.parse(String(call?.[1]?.body))).toEqual({
			confirmName: "Monsoon",
		});
	});
});

function ContextProbe() {
	const ctx = useProject();
	return (
		<p>
			{ctx.project.name}:{ctx.role}:{String(ctx.canEdit)}:
			{String(ctx.can("manage-members"))}
		</p>
	);
}

describe("ProjectContext", () => {
	it("exposes project, role, and canEdit to the features inside", () => {
		const role: Role = "editor";
		render(
			<MemoryRouter>
				<QueryClientProvider client={new QueryClient()}>
					<ProjectProvider
						project={{ ...monsoon, format: "film" }}
						role={role}
						userId="u1"
					>
						<ContextProbe />
					</ProjectProvider>
				</QueryClientProvider>
			</MemoryRouter>,
		);
		expect(screen.getByText("Monsoon:editor:true:false")).toBeInTheDocument();
	});
});
