import { join } from "node:path";
import { type Context, Hono } from "hono";
import { type Auth, CLIENT_IP_HEADER, createAuth } from "./auth/auth";
import type { AppEnv } from "./auth/session";
import { checkSignUp } from "./auth/signup";
import type { Config } from "./config";
import type { Db } from "./db/client";
import { ApiError, errorBody, handleError, notFound } from "./errors";
import { readerRoutes } from "./reader/routes";
import { createRealtime, type Realtime } from "./realtime/collab";
import { adminRoutes } from "./routes/admin";
import { archiveRoutes } from "./routes/archive";
import { boardRoutes } from "./routes/boards";
import { characterRoutes } from "./routes/characters";
import { fileRoutes } from "./routes/files";
import { instanceRoutes } from "./routes/instance";
import { invitationRoutes } from "./routes/invitations";
import { memberRoutes } from "./routes/members";
import { projectRoutes } from "./routes/projects";
import { COLLAB_PATH } from "./server";
import { createLocalStorage, type Storage } from "./storage/local";

export interface AppDeps {
	db: Db;
	auth: Auth;
	realtime: Realtime;
	storage: Storage;
	config: Config;
}

// The left-most X-Forwarded-For entry is the original client, but any client can write that
// header, so it is only read when a trusted proxy in front of Scene sets it.
function clientAddress(c: Context<AppEnv>, trustProxy: boolean): string | null {
	if (trustProxy) {
		const forwarded = c.req.header("x-forwarded-for")?.split(",")[0]?.trim();
		if (forwarded) return forwarded;
	}
	return c.env?.incoming?.socket?.remoteAddress ?? null;
}

function withClientAddress(c: Context<AppEnv>, trustProxy: boolean): Request {
	const request = new Request(c.req.raw);
	request.headers.delete(CLIENT_IP_HEADER);
	const address = clientAddress(c, trustProxy);
	if (address) request.headers.set(CLIENT_IP_HEADER, address);
	return request;
}

export function createApp(deps: AppDeps): Hono<AppEnv> {
	const app = new Hono<AppEnv>();
	app.onError(handleError);

	app.on(["GET", "POST"], "/api/auth/*", async (c) => {
		if (c.req.method === "POST" && c.req.path === "/api/auth/sign-up/email") {
			await checkSignUp(deps.db, c.req.raw);
		}
		return deps.auth.handler(withClientAddress(c, deps.config.trustProxy));
	});

	// /collab only speaks WebSocket; a plain request should not fall through to the web client.
	app.all(COLLAB_PATH, (c) =>
		c.json(
			errorBody(
				new ApiError(
					"invalid_request",
					"This address only accepts WebSocket connections",
				),
			),
			426,
		),
	);

	for (const routes of [
		instanceRoutes,
		adminRoutes,
		projectRoutes,
		memberRoutes,
		invitationRoutes,
		boardRoutes,
		characterRoutes,
		fileRoutes,
		archiveRoutes,
		readerRoutes,
	]) {
		app.route("/api", routes(deps));
	}

	app.all("/api/*", (c) => c.json(errorBody(notFound()), 404));
	return app;
}

export function createScene({ db, config }: { db: Db; config: Config }) {
	const auth = createAuth(db, config);
	const realtime = createRealtime({ db, auth });
	const storage = createLocalStorage(join(config.dataDir, "files"));
	const app = createApp({ db, auth, realtime, storage, config });
	return { app, auth, realtime, storage, db, config };
}

export type Scene = ReturnType<typeof createScene>;
