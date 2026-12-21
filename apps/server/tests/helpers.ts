import { mkdtemp, rm } from "node:fs/promises";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HocuspocusProvider } from "@hocuspocus/provider";
import { WebSocket } from "ws";
import * as Y from "yjs";
import { createScene, type Scene } from "../src/app";
import type { Config } from "../src/config";
import { createDb, type DbHandle } from "../src/db/client";
import { listen } from "../src/server";

export const PUBLIC_URL = "http://localhost:3000";
const PASSWORD = "correct horse battery";

export interface Client {
	id: string;
	name: string;
	email: string;
	cookie: string;
	request: (path: string, init?: RequestInit) => Promise<Response>;
	get: (path: string) => Promise<Response>;
	post: (path: string, body?: unknown) => Promise<Response>;
	patch: (path: string, body: unknown) => Promise<Response>;
	del: (path: string, body?: unknown) => Promise<Response>;
}

export interface TestEnv {
	scene: Scene;
	handle: DbHandle;
	config: Config;
	request: (path: string, init?: RequestInit) => Promise<Response>;
	signUp: (name: string, options?: { invite?: string }) => Promise<Client>;
	signIn: (email: string, password?: string) => Promise<Response>;
	clientFor: (
		user: { id: string; name: string; email: string },
		cookie: string,
	) => Client;
	close: () => Promise<void>;
}

export function cookieFrom(response: Response): string {
	return response.headers
		.getSetCookie()
		.map((line) => line.split(";")[0])
		.filter((pair): pair is string => Boolean(pair) && !pair?.endsWith("="))
		.join("; ");
}

export async function setup(
	options: {
		handle?: DbHandle;
		dataDir?: string;
		config?: Partial<Config>;
	} = {},
): Promise<TestEnv> {
	const dataDir =
		options.dataDir ?? (await mkdtemp(join(tmpdir(), "scene-test-")));
	const handle =
		options.handle ?? (await createDb({ databaseUrl: null, dataDir: null }));
	const config: Config = {
		port: 0,
		dataDir,
		databaseUrl: null,
		publicUrl: PUBLIC_URL,
		authSecret: "test-secret-that-is-long-enough-for-better-auth",
		trustProxy: false,
		readerScripted: false,
		...options.config,
	};
	const scene = createScene({ db: handle.db, config });

	const request = (path: string, init: RequestInit = {}) => {
		const headers = new Headers(init.headers);
		if (!headers.has("origin")) headers.set("origin", PUBLIC_URL);
		return Promise.resolve(
			scene.app.request(`${PUBLIC_URL}${path}`, { ...init, headers }),
		);
	};

	const clientFor = (
		user: { id: string; name: string; email: string },
		cookie: string,
	): Client => {
		const send = (path: string, init: RequestInit = {}) => {
			const headers = new Headers(init.headers);
			headers.set("cookie", cookie);
			return request(path, { ...init, headers });
		};
		const withBody = (method: string) => (path: string, body?: unknown) =>
			send(path, {
				method,
				headers: { "content-type": "application/json" },
				body: body === undefined ? undefined : JSON.stringify(body),
			});
		return {
			...user,
			cookie,
			request: send,
			get: (path) => send(path),
			post: withBody("POST"),
			patch: withBody("PATCH"),
			del: withBody("DELETE"),
		};
	};

	const signUp = async (
		name: string,
		signUpOptions: { invite?: string } = {},
	) => {
		const email = `${name.toLowerCase()}@example.org`;
		const headers: Record<string, string> = {
			"content-type": "application/json",
		};
		if (signUpOptions.invite) headers["x-scene-invite"] = signUpOptions.invite;
		const response = await request("/api/auth/sign-up/email", {
			method: "POST",
			headers,
			body: JSON.stringify({ name, email, password: PASSWORD }),
		});
		if (response.status !== 200) {
			throw new Error(
				`sign-up failed: ${response.status} ${await response.text()}`,
			);
		}
		const body = (await response.json()) as { user: { id: string } };
		return clientFor({ id: body.user.id, name, email }, cookieFrom(response));
	};

	const signIn = (email: string, password = PASSWORD) =>
		request("/api/auth/sign-in/email", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ email, password }),
		});

	return {
		scene,
		handle,
		config,
		request,
		signUp,
		signIn,
		clientFor,
		close: async () => {
			await scene.realtime.hocuspocus.destroy();
			if (!options.handle) await handle.close();
			if (!options.dataDir) await rm(dataDir, { recursive: true, force: true });
		},
	};
}

export async function json<T>(response: Response): Promise<T> {
	return (await response.json()) as T;
}

export async function createProject(
	client: Client,
	name = "Film",
	format = "film",
): Promise<string> {
	const response = await client.post("/api/projects", { name, format });
	if (response.status !== 201) {
		throw new Error(`create project failed: ${response.status}`);
	}
	const body = await json<{ project: { id: string } }>(response);
	return body.project.id;
}

// Owner invites `client` with a role and `client` accepts.
export async function addMember(
	owner: Client,
	projectId: string,
	client: Client,
	role: "editor" | "viewer",
): Promise<void> {
	const created = await owner.post(`/api/projects/${projectId}/invitations`, {
		role,
	});
	const { url } = await json<{ url: string }>(created);
	const token = url.split("/").pop();
	const accepted = await client.post(`/api/invitations/${token}/accept`);
	if (accepted.status !== 200) {
		throw new Error(`accept failed: ${accepted.status}`);
	}
}

export interface Running {
	server: Server;
	wsUrl: string;
	stop: () => Promise<void>;
}

export async function startServer(env: TestEnv): Promise<Running> {
	const server = await listen(env.scene, 0);
	const { port } = server.address() as AddressInfo;
	return {
		server,
		wsUrl: `ws://127.0.0.1:${port}/collab`,
		stop: () =>
			new Promise<void>((resolve) => {
				server.closeAllConnections();
				server.close(() => resolve());
			}),
	};
}

export function connect(
	running: Running,
	name: string,
	cookie: string | null,
	doc: Y.Doc = new Y.Doc(),
): HocuspocusProvider {
	class CookieWebSocket extends WebSocket {
		constructor(url: string) {
			super(url, cookie ? { headers: { cookie } } : {});
		}
	}
	return new HocuspocusProvider({
		url: running.wsUrl,
		name,
		document: doc,
		token: "cookie",
		WebSocketPolyfill: CookieWebSocket,
	});
}

export async function waitFor(
	check: () => boolean | Promise<boolean>,
	timeoutMs = 5000,
): Promise<void> {
	const start = Date.now();
	while (!(await check())) {
		if (Date.now() - start > timeoutMs) throw new Error("timed out waiting");
		await new Promise((resolve) => setTimeout(resolve, 25));
	}
}
