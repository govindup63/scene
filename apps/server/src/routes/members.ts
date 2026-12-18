import {
	type Member,
	type MembersResponse,
	type Role,
	updateMemberRequest,
} from "@scene/shared";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import type { AppDeps } from "../app";
import { requireRole } from "../auth/require-role";
import { type AppEnv, requireUser } from "../auth/session";
import type { Db } from "../db/client";
import { memberships, user } from "../db/schema";
import { conflict, forbidden, notFound, parseBody } from "../errors";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const memberColumns = {
	userId: memberships.userId,
	name: user.name,
	email: user.email,
	role: memberships.role,
};

function toMember(row: {
	userId: string;
	name: string;
	email: string;
	role: string;
}): Member {
	return { ...row, role: row.role as Role };
}

async function currentRole(tx: Tx, projectId: string, userId: string) {
	const [row] = await tx
		.select({ role: memberships.role })
		.from(memberships)
		.where(
			and(eq(memberships.projectId, projectId), eq(memberships.userId, userId)),
		)
		.for("update");
	return row?.role ?? null;
}

// The last-owner check runs inside the same transaction as the change (FR-022).
async function assertAnotherOwner(tx: Tx, projectId: string): Promise<void> {
	const owners = await tx
		.select({ userId: memberships.userId })
		.from(memberships)
		.where(
			and(eq(memberships.projectId, projectId), eq(memberships.role, "owner")),
		)
		.for("update");
	if (owners.length <= 1) {
		throw conflict("A project needs at least one owner");
	}
}

export function memberRoutes({ db, auth, realtime }: AppDeps) {
	const routes = new Hono<AppEnv>();
	const signedIn = requireUser(auth);

	routes.get(
		"/projects/:id/members",
		signedIn,
		requireRole(db, "viewer"),
		async (c) => {
			const rows = await db
				.select(memberColumns)
				.from(memberships)
				.innerJoin(user, eq(user.id, memberships.userId))
				.where(eq(memberships.projectId, c.get("projectId")))
				.orderBy(memberships.createdAt);
			const body: MembersResponse = { members: rows.map(toMember) };
			return c.json(body);
		},
	);

	routes.patch(
		"/projects/:id/members/:userId",
		signedIn,
		requireRole(db, "owner"),
		async (c) => {
			const { role } = await parseBody(c, updateMemberRequest);
			const projectId = c.get("projectId");
			const userId = c.req.param("userId");
			await db.transaction(async (tx) => {
				const before = await currentRole(tx, projectId, userId);
				if (!before) throw notFound();
				if (before === "owner" && role !== "owner") {
					await assertAnotherOwner(tx, projectId);
				}
				await tx
					.update(memberships)
					.set({ role })
					.where(
						and(
							eq(memberships.projectId, projectId),
							eq(memberships.userId, userId),
						),
					);
			});
			const [row] = await db
				.select(memberColumns)
				.from(memberships)
				.innerJoin(user, eq(user.id, memberships.userId))
				.where(
					and(
						eq(memberships.projectId, projectId),
						eq(memberships.userId, userId),
					),
				);
			if (!row) throw notFound();
			realtime.broadcast(projectId, { type: "members-changed" });
			realtime.applyAccess(projectId, userId, role);
			return c.json({ member: toMember(row) });
		},
	);

	routes.delete(
		"/projects/:id/members/:userId",
		signedIn,
		requireRole(db, "viewer"),
		async (c) => {
			const projectId = c.get("projectId");
			const userId = c.req.param("userId");
			if (c.get("role") !== "owner" && userId !== c.get("user").id) {
				throw forbidden();
			}
			await db.transaction(async (tx) => {
				const before = await currentRole(tx, projectId, userId);
				if (!before) throw notFound();
				if (before === "owner") await assertAnotherOwner(tx, projectId);
				await tx
					.delete(memberships)
					.where(
						and(
							eq(memberships.projectId, projectId),
							eq(memberships.userId, userId),
						),
					);
			});
			realtime.broadcast(projectId, { type: "members-changed" });
			realtime.applyAccess(projectId, userId, null);
			return c.body(null, 204);
		},
	);

	return routes;
}
