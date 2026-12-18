import type { IncomingMessage } from "node:http";
import type { Role } from "@scene/shared";
import type { MiddlewareHandler } from "hono";
import { ApiError, forbidden } from "../errors";
import type { Auth } from "./auth";

export interface SessionUser {
	id: string;
	name: string;
	email: string;
	isAdmin: boolean;
}

export type AppEnv = {
	// Set by @hono/node-server; absent when the app is called directly, as in tests.
	Bindings: { incoming?: Pick<IncomingMessage, "socket"> };
	Variables: { user: SessionUser; projectId: string; role: Role };
};

export async function getSessionUser(
	auth: Auth,
	headers: Headers,
): Promise<SessionUser | null> {
	const result = await auth.api.getSession({ headers });
	if (!result || result.user.banned) return null;
	const { id, name, email, role } = result.user;
	return { id, name, email, isAdmin: role === "admin" };
}

export function requireUser(auth: Auth): MiddlewareHandler<AppEnv> {
	return async (c, next) => {
		const user = await getSessionUser(auth, c.req.raw.headers);
		if (!user) throw new ApiError("unauthenticated", "Sign in to continue");
		c.set("user", user);
		await next();
	};
}

export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
	if (!c.get("user").isAdmin) throw forbidden("Only an admin can do this");
	await next();
};
