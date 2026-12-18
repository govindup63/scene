import { randomUUID } from "node:crypto";
import {
	type Board,
	type BoardsResponse,
	boardDocName,
	createBoardRequest,
	updateBoardRequest,
} from "@scene/shared";
import { asc, eq, max } from "drizzle-orm";
import { Hono } from "hono";
import type { AppDeps } from "../app";
import { type ProjectResolver, requireRole } from "../auth/require-role";
import { type AppEnv, requireUser } from "../auth/session";
import { boards } from "../db/schema";
import { notFound, parseBody } from "../errors";

function toBoard(row: typeof boards.$inferSelect): Board {
	return { id: row.id, name: row.name, position: row.position };
}

export function boardRoutes({ db, auth, realtime }: AppDeps) {
	const routes = new Hono<AppEnv>();
	const signedIn = requireUser(auth);

	const boardProject: ProjectResolver = async (c) => {
		const [row] = await db
			.select({ projectId: boards.projectId })
			.from(boards)
			.where(eq(boards.id, c.req.param("boardId") ?? ""));
		return row?.projectId ?? null;
	};

	routes.get(
		"/projects/:id/boards",
		signedIn,
		requireRole(db, "viewer"),
		async (c) => {
			const rows = await db
				.select()
				.from(boards)
				.where(eq(boards.projectId, c.get("projectId")))
				.orderBy(asc(boards.position), asc(boards.createdAt));
			const body: BoardsResponse = { boards: rows.map(toBoard) };
			return c.json(body);
		},
	);

	routes.post(
		"/projects/:id/boards",
		signedIn,
		requireRole(db, "editor"),
		async (c) => {
			const { name } = await parseBody(c, createBoardRequest);
			const projectId = c.get("projectId");
			const [last] = await db
				.select({ position: max(boards.position) })
				.from(boards)
				.where(eq(boards.projectId, projectId));
			const position = (last?.position ?? -1) + 1;
			const [row] = await db
				.insert(boards)
				.values({ id: randomUUID(), projectId, name, position })
				.returning();
			if (!row) throw new Error("board insert returned nothing");
			realtime.broadcast(projectId, { type: "boards-changed" });
			return c.json({ board: toBoard(row) }, 201);
		},
	);

	routes.patch(
		"/boards/:boardId",
		signedIn,
		requireRole(db, "editor", boardProject),
		async (c) => {
			const input = await parseBody(c, updateBoardRequest);
			const [row] = await db
				.update(boards)
				.set(input)
				.where(eq(boards.id, c.req.param("boardId")))
				.returning();
			if (!row) throw notFound();
			realtime.broadcast(c.get("projectId"), { type: "boards-changed" });
			return c.json({ board: toBoard(row) });
		},
	);

	routes.delete(
		"/boards/:boardId",
		signedIn,
		requireRole(db, "editor", boardProject),
		async (c) => {
			const boardId = c.req.param("boardId");
			await db.delete(boards).where(eq(boards.id, boardId));
			await realtime.deleteDocument(boardDocName(boardId));
			realtime.broadcast(c.get("projectId"), { type: "boards-changed" });
			realtime.broadcast(c.get("projectId"), { type: "characters-changed" });
			return c.body(null, 204);
		},
	);

	return routes;
}
