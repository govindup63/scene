import { randomUUID } from "node:crypto";
import {
	createProjectRequest,
	deleteProjectRequest,
	type Project,
	type ProjectFormat,
	type ProjectsResponse,
	type Role,
	updateProjectRequest,
} from "@scene/shared";
import { desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import type { AppDeps } from "../app";
import { requireRole } from "../auth/require-role";
import { type AppEnv, requireUser } from "../auth/session";
import type { Db } from "../db/client";
import { boards, memberships, projects } from "../db/schema";
import { invalid, notFound, parseBody } from "../errors";

type ProjectRow = typeof projects.$inferSelect;

function toProject(row: ProjectRow): Project {
	return {
		id: row.id,
		name: row.name,
		format: row.format as ProjectFormat,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
	};
}

async function findProject(db: Db, id: string): Promise<ProjectRow> {
	const [row] = await db.select().from(projects).where(eq(projects.id, id));
	if (!row) throw notFound();
	return row;
}

export function projectRoutes({ db, auth, realtime, storage }: AppDeps) {
	const routes = new Hono<AppEnv>();
	const user = requireUser(auth);

	routes.get("/projects", user, async (c) => {
		const rows = await db
			.select({
				id: projects.id,
				name: projects.name,
				format: projects.format,
				role: memberships.role,
				updatedAt: projects.updatedAt,
			})
			.from(memberships)
			.innerJoin(projects, eq(projects.id, memberships.projectId))
			.where(eq(memberships.userId, c.get("user").id))
			.orderBy(desc(projects.updatedAt));
		const body: ProjectsResponse = {
			projects: rows.map((row) => ({
				id: row.id,
				name: row.name,
				format: row.format as ProjectFormat,
				role: row.role as Role,
				updatedAt: row.updatedAt.toISOString(),
			})),
		};
		return c.json(body);
	});

	routes.post("/projects", user, async (c) => {
		const input = await parseBody(c, createProjectRequest);
		const userId = c.get("user").id;
		const id = randomUUID();
		const row = await db.transaction(async (tx) => {
			const [created] = await tx
				.insert(projects)
				.values({
					id,
					name: input.name,
					format: input.format,
					createdBy: userId,
				})
				.returning();
			await tx
				.insert(memberships)
				.values({ projectId: id, userId, role: "owner" });
			await tx
				.insert(boards)
				.values({ id: randomUUID(), projectId: id, name: "Desk", position: 0 });
			return created;
		});
		if (!row) throw new Error("project insert returned nothing");
		return c.json({ project: toProject(row) }, 201);
	});

	routes.get("/projects/:id", user, requireRole(db, "viewer"), async (c) => {
		const row = await findProject(db, c.get("projectId"));
		return c.json({ project: toProject(row), role: c.get("role") });
	});

	routes.patch("/projects/:id", user, requireRole(db, "editor"), async (c) => {
		const input = await parseBody(c, updateProjectRequest);
		const [row] = await db
			.update(projects)
			.set({ ...input, updatedAt: new Date() })
			.where(eq(projects.id, c.get("projectId")))
			.returning();
		if (!row) throw notFound();
		return c.json({ project: toProject(row) });
	});

	routes.delete("/projects/:id", user, requireRole(db, "owner"), async (c) => {
		const input = await parseBody(c, deleteProjectRequest);
		const projectId = c.get("projectId");
		const row = await findProject(db, projectId);
		if (input.confirmName !== row.name) {
			throw invalid("The confirmation does not match the project name");
		}
		realtime.broadcast(projectId, { type: "project-deleted" });
		realtime.closeProject(projectId);
		await db.delete(projects).where(eq(projects.id, projectId));
		await storage.remove(projectId);
		return c.body(null, 204);
	});

	return routes;
}
