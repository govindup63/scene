import type { Role } from "@scene/shared";
import { act, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ProjectContextValue } from "../src/features/projects/ProjectContext";
import { mockFetch, signedIn } from "./helpers";
import { currentLocation, renderAt } from "./render";

const captured: { handle?: ProjectContextValue["handleMessage"] } = {};

vi.mock("../src/features/page/PageEditor", async () => {
	const { useProject } = await import(
		"../src/features/projects/ProjectContext"
	);
	return {
		PageEditor: () => {
			captured.handle = useProject().handleMessage;
			return null;
		},
	};
});

const monsoon = {
	id: "p1",
	name: "Monsoon",
	format: "film",
	createdAt: "",
	updatedAt: "",
};

describe("project messages from the real-time server", () => {
	it("refetches the role on access-changed for this user and leaves on project-deleted", async () => {
		let role: Role = "editor";
		mockFetch({
			...signedIn,
			"GET /api/projects/p1": () => ({ body: { project: monsoon, role } }),
			"GET /api/projects": { body: { projects: [] } },
		});
		renderAt("/p/p1/script");
		await screen.findByRole("heading", { name: "Monsoon" });
		expect(screen.queryByText("Read only")).not.toBeInTheDocument();

		role = "viewer";
		await act(async () =>
			captured.handle?.({ type: "access-changed", userId: "someone-else" }),
		);
		expect(screen.queryByText("Read only")).not.toBeInTheDocument();

		await act(async () =>
			captured.handle?.({ type: "access-changed", userId: "u1" }),
		);
		expect(await screen.findByText("Read only")).toBeInTheDocument();

		await act(async () => captured.handle?.({ type: "project-deleted" }));
		await waitFor(() => expect(currentLocation()).toBe("/"));
		expect(await screen.findByText(/Monsoon was deleted/)).toBeInTheDocument();
	});

	it("shows not found when access-changed reveals the user was removed", async () => {
		let removed = false;
		mockFetch({
			...signedIn,
			"GET /api/projects/p1": () =>
				removed
					? {
							status: 404,
							body: { error: { code: "not_found", message: "Not found" } },
						}
					: { body: { project: monsoon, role: "editor" } },
		});
		renderAt("/p/p1/script");
		await screen.findByRole("heading", { name: "Monsoon" });
		removed = true;
		await act(async () =>
			captured.handle?.({ type: "access-changed", userId: "u1" }),
		);
		expect(
			await screen.findByRole("heading", { name: "Not found" }),
		).toBeInTheDocument();
	});
});
