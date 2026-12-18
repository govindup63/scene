import { randomUUID } from "node:crypto";
import {
	type AdminUser,
	type AdminUsersResponse,
	type PasswordResetInfo,
	passwordResetRequest,
	type ResetLinkResponse,
	updateSettingsRequest,
	updateUserRequest,
} from "@scene/shared";
import { and, asc, eq, isNull, ne, or } from "drizzle-orm";
import { Hono } from "hono";
import type { AppDeps } from "../app";
import { type AppEnv, requireAdmin, requireUser } from "../auth/session";
import type { Db } from "../db/client";
import { passwordResetLinks, session, user } from "../db/schema";
import { conflict, notFound, parseBody } from "../errors";
import { getSettings, updateSettings } from "../settings";
import { hashToken, newToken } from "../tokens";

const RESET_VALID_FOR_MS = 24 * 60 * 60 * 1000;

type UserRow = typeof user.$inferSelect;

function toAdminUser(row: UserRow): AdminUser {
	return {
		id: row.id,
		name: row.name,
		email: row.email,
		isAdmin: row.role === "admin",
		disabled: Boolean(row.banned),
		createdAt: row.createdAt.toISOString(),
	};
}

async function findUser(db: Db, id: string): Promise<UserRow> {
	const [row] = await db.select().from(user).where(eq(user.id, id));
	if (!row) throw notFound();
	return row;
}

async function findUsableResetLink(db: Db, token: string) {
	const [row] = await db
		.select()
		.from(passwordResetLinks)
		.where(eq(passwordResetLinks.tokenHash, hashToken(token)));
	if (!row || row.usedAt || row.expiresAt.getTime() <= Date.now()) {
		throw notFound();
	}
	return row;
}

export function adminRoutes({ db, auth, realtime }: AppDeps) {
	const routes = new Hono<AppEnv>();
	const admin = [requireUser(auth), requireAdmin] as const;

	routes.get("/admin/settings", ...admin, async (c) =>
		c.json(await getSettings(db)),
	);

	routes.patch("/admin/settings", ...admin, async (c) => {
		const input = await parseBody(c, updateSettingsRequest);
		return c.json(await updateSettings(db, input));
	});

	routes.get("/admin/users", ...admin, async (c) => {
		const rows = await db.select().from(user).orderBy(asc(user.createdAt));
		const body: AdminUsersResponse = { users: rows.map(toAdminUser) };
		return c.json(body);
	});

	routes.patch("/admin/users/:userId", ...admin, async (c) => {
		const input = await parseBody(c, updateUserRequest);
		const userId = c.req.param("userId");
		const updated = await db.transaction(async (tx) => {
			const [target] = await tx
				.select()
				.from(user)
				.where(eq(user.id, userId))
				.for("update");
			if (!target) throw notFound();
			const losesAdmin =
				target.role === "admin" &&
				!target.banned &&
				(input.isAdmin === false || input.disabled === true);
			if (losesAdmin) {
				const others = await tx
					.select({ id: user.id })
					.from(user)
					.where(
						and(
							eq(user.role, "admin"),
							ne(user.id, userId),
							or(isNull(user.banned), eq(user.banned, false)),
						),
					)
					.for("update");
				if (others.length === 0) {
					throw conflict("The instance needs at least one enabled admin");
				}
			}
			const changes: Partial<typeof user.$inferInsert> = {};
			if (input.isAdmin !== undefined) {
				changes.role = input.isAdmin ? "admin" : "user";
			}
			if (input.disabled !== undefined) changes.banned = input.disabled;
			if (Object.keys(changes).length === 0) return target;
			const [row] = await tx
				.update(user)
				.set({ ...changes, updatedAt: new Date() })
				.where(eq(user.id, userId))
				.returning();
			return row ?? target;
		});
		if (input.disabled) {
			await db.delete(session).where(eq(session.userId, userId));
			realtime.disconnectUser(userId);
		}
		return c.json(toAdminUser(updated));
	});

	routes.post("/admin/users/:userId/reset-link", ...admin, async (c) => {
		const target = await findUser(db, c.req.param("userId"));
		const token = newToken();
		const expiresAt = new Date(Date.now() + RESET_VALID_FOR_MS);
		await db.insert(passwordResetLinks).values({
			id: randomUUID(),
			userId: target.id,
			tokenHash: hashToken(token),
			expiresAt,
		});
		const body: ResetLinkResponse = {
			url: `/reset/${token}`,
			expiresAt: expiresAt.toISOString(),
		};
		return c.json(body);
	});

	routes.get("/password-reset/:token", async (c) => {
		const link = await findUsableResetLink(db, c.req.param("token"));
		const target = await findUser(db, link.userId);
		const body: PasswordResetInfo = { email: target.email };
		return c.json(body);
	});

	routes.post("/password-reset/:token", async (c) => {
		const link = await findUsableResetLink(db, c.req.param("token"));
		const { newPassword } = await parseBody(c, passwordResetRequest);
		const claimed = await db
			.update(passwordResetLinks)
			.set({ usedAt: new Date() })
			.where(
				and(
					eq(passwordResetLinks.id, link.id),
					isNull(passwordResetLinks.usedAt),
				),
			)
			.returning({ id: passwordResetLinks.id });
		if (claimed.length === 0) throw notFound();
		const context = await auth.$context;
		const hash = await context.password.hash(newPassword);
		await context.internalAdapter.updatePassword(link.userId, hash);
		await db.delete(session).where(eq(session.userId, link.userId));
		return c.body(null, 204);
	});

	return routes;
}
