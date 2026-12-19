import { vi } from "vitest";

export interface MockResponse {
	status?: number;
	body?: unknown;
	text?: string;
}

type Route = MockResponse | ((init: RequestInit) => MockResponse);

// Keys are "METHOD /path", matched against the pathname of the requested URL.
export function mockFetch(routes: Record<string, Route>) {
	const fetchMock = vi.fn(
		async (input: RequestInfo | URL, init: RequestInit = {}) => {
			const url = new URL(
				input instanceof Request ? input.url : String(input),
				"http://localhost",
			);
			const method = (
				init.method ?? (input instanceof Request ? input.method : "GET")
			).toUpperCase();
			const key = `${method} ${url.pathname}`;
			const route = routes[key];
			if (!route) {
				return new Response(
					JSON.stringify({
						error: { code: "unknown", message: `unmocked ${key}` },
					}),
					{
						status: 500,
					},
				);
			}
			const response = typeof route === "function" ? route(init) : route;
			const status = response.status ?? 200;
			if (status === 204) return new Response(null, { status });
			const payload = response.text ?? JSON.stringify(response.body ?? {});
			return new Response(payload, {
				status,
				headers: { "content-type": "application/json" },
			});
		},
	);
	vi.stubGlobal("fetch", fetchMock);
	return fetchMock;
}

export const signedIn = {
	"GET /api/me": {
		body: {
			user: {
				id: "u1",
				name: "Asha",
				email: "asha@example.com",
				isAdmin: false,
			},
		},
	},
};

export const signedOut = {
	"GET /api/me": {
		status: 401,
		body: { error: { code: "unauthenticated", message: "Sign in" } },
	},
};

export const openInstance = {
	"GET /api/instance": {
		body: { signupMode: "open", hasUsers: true, maxUploadBytes: 52428800 },
	},
};

// Leaves every GET of this path waiting, so a test can see the loading state.
export function hang(path: string) {
	const answer = globalThis.fetch;
	vi.stubGlobal(
		"fetch",
		vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
			const url = new URL(
				input instanceof Request ? input.url : String(input),
				"http://localhost",
			);
			if (url.pathname === path && (init?.method ?? "GET") === "GET")
				return new Promise<Response>(() => {});
			return answer(input, init);
		}),
	);
}
