import { randomUUID } from "node:crypto";
import {
	type Character,
	type CharactersResponse,
	characterNameKey,
	createCharacterRequest,
	updateCharacterRequest,
} from "@scene/shared";
import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import type { AppDeps } from "../app";
import { type ProjectResolver, requireRole } from "../auth/require-role";
import { type AppEnv, requireUser } from "../auth/session";
import type { Db } from "../db/client";
import { boards, characters } from "../db/schema";
import {
	conflict,
	invalid,
	isUniqueViolation,
	notFound,
	parseBody,
} from "../errors";

function toCharacter(row: typeof characters.$inferSelect): Character {
	return { id: row.id, name: row.name, boardId: row.boardId };
}

async function assertBoardInProject(
	db: Db,
	boardId: string | null | undefined,
	projectId: string,
): Promise<void> {
	if (!boardId) return;
	const [row] = await db
		.select({ id: boards.id })
		.from(boards)
		.where(and(eq(boards.id, boardId), eq(boards.projectId, projectId)));
	if (!row) throw invalid("That board is not in this project");
}

async function rethrowDuplicate<T>(work: Promise<T>): Promise<T> {
	try {
		return await work;
	} catch (error) {
		if (isUniqueViolation(error)) {
			throw conflict("A character with this name already exists");
		}
		throw error;
	}
}

export function characterRoutes({ db, auth, realtime }: AppDeps) {
	const routes = new Hono<AppEnv>();
	const signedIn = requireUser(auth);

	const characterProject: ProjectResolver = async (c) => {
		const [row] = await db
			.select({ projectId: characters.projectId })
			.from(characters)
			.where(eq(characters.id, c.req.param("characterId") ?? ""));
		return row?.projectId ?? null;
	};

	routes.get(
		"/projects/:id/characters",
		signedIn,
		requireRole(db, "viewer"),
		async (c) => {
			const rows = await db
				.select()
				.from(characters)
				.where(eq(characters.projectId, c.get("projectId")))
				.orderBy(asc(characters.createdAt));
			const body: CharactersResponse = { characters: rows.map(toCharacter) };
			return c.json(body);
		},
	);

	routes.post(
		"/projects/:id/characters",
		signedIn,
		requireRole(db, "editor"),
		async (c) => {
			const input = await parseBody(c, createCharacterRequest);
			const projectId = c.get("projectId");
			await assertBoardInProject(db, input.boardId, projectId);
			const [row] = await rethrowDuplicate(
				db
					.insert(characters)
					.values({
						id: randomUUID(),
						projectId,
						boardId: input.boardId,
						name: input.name,
						nameKey: characterNameKey(input.name),
					})
					.returning(),
			);
			if (!row) throw new Error("character insert returned nothing");
			realtime.broadcast(projectId, { type: "characters-changed" });
			return c.json({ character: toCharacter(row) }, 201);
		},
	);

	routes.patch(
		"/characters/:characterId",
		signedIn,
		requireRole(db, "editor", characterProject),
		async (c) => {
			const input = await parseBody(c, updateCharacterRequest);
			const projectId = c.get("projectId");
			await assertBoardInProject(db, input.boardId, projectId);
			const changes: Partial<typeof characters.$inferInsert> = {};
			if (input.name !== undefined) {
				changes.name = input.name;
				changes.nameKey = characterNameKey(input.name);
			}
			if (input.boardId !== undefined) changes.boardId = input.boardId;
			const id = c.req.param("characterId");
			const [row] =
				Object.keys(changes).length > 0
					? await rethrowDuplicate(
							db
								.update(characters)
								.set(changes)
								.where(eq(characters.id, id))
								.returning(),
						)
					: await db.select().from(characters).where(eq(characters.id, id));
			if (!row) throw notFound();
			realtime.broadcast(projectId, { type: "characters-changed" });
			return c.json({ character: toCharacter(row) });
		},
	);

	routes.delete(
		"/characters/:characterId",
		signedIn,
		requireRole(db, "editor", characterProject),
		async (c) => {
			await db
				.delete(characters)
				.where(eq(characters.id, c.req.param("characterId")));
			realtime.broadcast(c.get("projectId"), { type: "characters-changed" });
			return c.body(null, 204);
		},
	);

	return routes;
}
