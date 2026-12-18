import { atLeast, ROLES, type Role } from "@scene/shared";
import { and, eq } from "drizzle-orm";
import type { Context, MiddlewareHandler } from "hono";
import type { Db } from "../db/client";
import { memberships } from "../db/schema";
import { forbidden, notFound } from "../errors";
import type { AppEnv } from "./session";

export type ProjectResolver = (c: Context<AppEnv>) => Promise<string | null>;

const fromProjectParam: ProjectResolver = async (c) =>
	c.req.param("id") ?? null;

export async function roleIn(
	db: Db,
	projectId: string,
	userId: string,
): Promise<Role | null> {
	const [row] = await db
		.select({ role: memberships.role })
		.from(memberships)
		.where(
			and(eq(memberships.projectId, projectId), eq(memberships.userId, userId)),
		);
	return row && (ROLES as readonly string[]).includes(row.role)
		? (row.role as Role)
		: null;
}

// Non-members get 404 so they learn nothing about the project; members with too low a role get 403.
export function requireRole(
	db: Db,
	min: Role,
	resolveProject: ProjectResolver = fromProjectParam,
): MiddlewareHandler<AppEnv> {
	return async (c, next) => {
		const projectId = await resolveProject(c);
		if (!projectId) throw notFound();
		const role = await roleIn(db, projectId, c.get("user").id);
		if (!role) throw notFound();
		if (!atLeast(role, min)) throw forbidden();
		c.set("projectId", projectId);
		c.set("role", role);
		await next();
	};
}
