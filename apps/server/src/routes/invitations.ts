import { randomUUID } from "node:crypto";
import {
	type AcceptInvitationResponse,
	type CreateInvitationResponse,
	createInvitationRequest,
	type Invitation,
	type InvitationInfo,
	type InvitationRole,
	type InvitationsResponse,
} from "@scene/shared";
import { and, eq, gt, isNull } from "drizzle-orm";
import { Hono } from "hono";
import type { AppDeps } from "../app";
import { requireRole } from "../auth/require-role";
import { type AppEnv, requireUser } from "../auth/session";
import type { Db } from "../db/client";
import { invitations, memberships, projects } from "../db/schema";
import { conflict, forbidden, notFound, parseBody } from "../errors";
import { hashToken, newToken } from "../tokens";

const VALID_FOR_MS = 7 * 24 * 60 * 60 * 1000;

type InvitationRow = typeof invitations.$inferSelect;

function toInvitation(row: InvitationRow): Invitation {
	return {
		id: row.id,
		email: row.email,
		role: row.role as InvitationRole,
		expiresAt: row.expiresAt.toISOString(),
	};
}

async function findByToken(
	db: Db,
	token: string,
): Promise<InvitationRow | null> {
	const [row] = await db
		.select()
		.from(invitations)
		.where(eq(invitations.tokenHash, hashToken(token)));
	return row ?? null;
}

const isPending = (row: InvitationRow) =>
	row.acceptedAt === null && row.expiresAt.getTime() > Date.now();

export async function findPendingInvitation(
	db: Db,
	token: string,
): Promise<InvitationRow | null> {
	const row = await findByToken(db, token);
	return row && isPending(row) ? row : null;
}

export function invitationRoutes({ db, auth, realtime }: AppDeps) {
	const routes = new Hono<AppEnv>();
	const signedIn = requireUser(auth);

	routes.get(
		"/projects/:id/invitations",
		signedIn,
		requireRole(db, "owner"),
		async (c) => {
			const rows = await db
				.select()
				.from(invitations)
				.where(
					and(
						eq(invitations.projectId, c.get("projectId")),
						isNull(invitations.acceptedAt),
						gt(invitations.expiresAt, new Date()),
					),
				)
				.orderBy(invitations.expiresAt);
			const body: InvitationsResponse = { invitations: rows.map(toInvitation) };
			return c.json(body);
		},
	);

	routes.post(
		"/projects/:id/invitations",
		signedIn,
		requireRole(db, "owner"),
		async (c) => {
			const input = await parseBody(c, createInvitationRequest);
			const token = newToken();
			const [row] = await db
				.insert(invitations)
				.values({
					id: randomUUID(),
					projectId: c.get("projectId"),
					tokenHash: hashToken(token),
					email: input.email ?? null,
					role: input.role,
					invitedBy: c.get("user").id,
					expiresAt: new Date(Date.now() + VALID_FOR_MS),
				})
				.returning();
			if (!row) throw new Error("invitation insert returned nothing");
			realtime.broadcast(c.get("projectId"), { type: "members-changed" });
			const body: CreateInvitationResponse = {
				invitation: toInvitation(row),
				url: `/invite/${token}`,
			};
			return c.json(body, 201);
		},
	);

	routes.delete(
		"/projects/:id/invitations/:invitationId",
		signedIn,
		requireRole(db, "owner"),
		async (c) => {
			const deleted = await db
				.delete(invitations)
				.where(
					and(
						eq(invitations.id, c.req.param("invitationId")),
						eq(invitations.projectId, c.get("projectId")),
					),
				)
				.returning({ id: invitations.id });
			if (deleted.length === 0) throw notFound();
			realtime.broadcast(c.get("projectId"), { type: "members-changed" });
			return c.body(null, 204);
		},
	);

	routes.get("/invitations/:token", async (c) => {
		const row = await findPendingInvitation(db, c.req.param("token"));
		if (!row) throw notFound();
		const [project] = await db
			.select({ name: projects.name })
			.from(projects)
			.where(eq(projects.id, row.projectId));
		if (!project) throw notFound();
		const body: InvitationInfo = {
			projectName: project.name,
			role: row.role as InvitationRole,
			email: row.email,
		};
		return c.json(body);
	});

	routes.post("/invitations/:token/accept", signedIn, async (c) => {
		const me = c.get("user");
		const row = await findByToken(db, c.req.param("token"));
		if (!row) throw notFound();
		if (row.acceptedAt !== null) {
			throw conflict("This invitation has already been used");
		}
		if (!isPending(row)) throw notFound();
		if (row.email && row.email.toLowerCase() !== me.email.toLowerCase()) {
			throw forbidden("This invitation is for a different email address");
		}
		await db.transaction(async (tx) => {
			const claimed = await tx
				.update(invitations)
				.set({ acceptedAt: new Date(), acceptedBy: me.id })
				.where(and(eq(invitations.id, row.id), isNull(invitations.acceptedAt)))
				.returning({ id: invitations.id });
			if (claimed.length === 0) {
				throw conflict("This invitation has already been used");
			}
			// Someone who is already a member keeps their current role.
			await tx
				.insert(memberships)
				.values({ projectId: row.projectId, userId: me.id, role: row.role })
				.onConflictDoNothing();
		});
		realtime.broadcast(row.projectId, { type: "members-changed" });
		const body: AcceptInvitationResponse = { projectId: row.projectId };
		return c.json(body);
	});

	return routes;
}
