import { describe, expect, it, vi } from "vitest";
import { ApiError, api } from "../src/lib/api";
import { mockFetch } from "./helpers";

describe("api client", () => {
	it("returns the parsed body on success", async () => {
		const fetchMock = mockFetch({
			"GET /api/instance": {
				body: { signupMode: "open", hasUsers: true, maxUploadBytes: 10 },
			},
		});
		await expect(api.instance()).resolves.toEqual({
			signupMode: "open",
			hasUsers: true,
			maxUploadBytes: 10,
		});
		const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
		expect(init.credentials).toBe("include");
	});

	it("maps an error body to ApiError with code, status, and message", async () => {
		mockFetch({
			"GET /api/projects/p1": {
				status: 404,
				body: { error: { code: "not_found", message: "Not found" } },
			},
		});
		const error = await api.projects.get("p1").catch((e: unknown) => e);
		expect(error).toBeInstanceOf(ApiError);
		expect(error).toMatchObject({
			status: 404,
			code: "not_found",
			message: "Not found",
		});
	});

	it("keeps maxBytes on file_too_large", async () => {
		mockFetch({
			"POST /api/projects/p1/files": {
				status: 413,
				body: {
					error: { code: "file_too_large", message: "Too large" },
					maxBytes: 1024,
				},
			},
		});
		const error = await api.files
			.upload("p1", new File(["x"], "a.png"))
			.catch((e: unknown) => e);
		expect(error).toMatchObject({
			status: 413,
			code: "file_too_large",
			maxBytes: 1024,
		});
	});

	it("uses a status-derived code when the body is not the error shape", async () => {
		mockFetch({ "GET /api/me": { status: 401, text: "nope" } });
		await expect(api.me()).rejects.toMatchObject({
			status: 401,
			code: "unauthenticated",
		});
	});

	it("explains a server error that has no error body in plain words", async () => {
		mockFetch({ "GET /api/instance": { status: 502, text: "" } });
		await expect(api.instance()).rejects.toMatchObject({
			status: 502,
			code: "unknown",
			message: "The server could not answer. Try again in a moment.",
		});
	});

	it("reports a network failure as status 0", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
		);
		await expect(api.projects.list()).rejects.toMatchObject({
			status: 0,
			code: "network_error",
		});
	});

	it("sends JSON bodies and resolves 204 as undefined", async () => {
		const fetchMock = mockFetch({ "DELETE /api/projects/p1": { status: 204 } });
		await expect(api.projects.remove("p1", "Kitchen")).resolves.toBeUndefined();
		const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
		expect(init.body).toBe(JSON.stringify({ confirmName: "Kitchen" }));
		expect(new Headers(init.headers).get("content-type")).toBe(
			"application/json",
		);
	});

	it("covers member, invitation, and admin routes with the right method and path", async () => {
		const fetchMock = mockFetch({
			"PATCH /api/projects/p1/members/u2": {
				body: { member: { userId: "u2" } },
			},
			"POST /api/projects/p1/invitations": {
				status: 201,
				body: { invitation: { id: "i1" }, url: "/invite/t" },
			},
			"POST /api/invitations/t%2Fx/accept": { body: { projectId: "p1" } },
			"POST /api/admin/users/u3/reset-link": {
				body: { url: "/reset/r", expiresAt: "x" },
			},
		});
		await api.members.update("p1", "u2", "viewer");
		await api.invitations.create("p1", { role: "editor" });
		await api.invitations.accept("t/x");
		await api.admin.issueResetLink("u3");
		expect(fetchMock).toHaveBeenCalledTimes(4);
	});
});
