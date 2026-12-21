import type { FormatId } from "@scene/script";
import { boardDocName, scriptDocName } from "@scene/shared";
import { asc, eq } from "drizzle-orm";
import type * as Y from "yjs";
import type { AppDeps } from "../app";
import { boards, characters, projects } from "../db/schema";
import { notFound } from "../errors";
import type { ReaderModel } from "./model/types";
import {
	type BoardSource,
	type CharacterSource,
	estimateTokens,
	scriptElements,
} from "./reading";

export interface ProjectMaterial {
	title: string;
	format: FormatId;
	script: Y.Doc;
	boards: BoardSource[];
	characters: CharacterSource[];
}

// The project as it is now, open edits included.
export async function loadMaterial(
	{ db, realtime }: AppDeps,
	projectId: string,
): Promise<ProjectMaterial> {
	const [project] = await db
		.select({ name: projects.name, format: projects.format })
		.from(projects)
		.where(eq(projects.id, projectId));
	if (!project) throw notFound();
	const script = await realtime.readDocument(scriptDocName(projectId));
	const titlePage = script.getMap<unknown>("titlePage").get("title");
	const boardRows = await db
		.select({ id: boards.id, name: boards.name })
		.from(boards)
		.where(eq(boards.projectId, projectId))
		.orderBy(asc(boards.position));
	const boardSources = await Promise.all(
		boardRows.map(async (board) => ({
			...board,
			doc: await realtime.readDocument(boardDocName(board.id)),
		})),
	);
	const characterRows = await db
		.select({ id: characters.id, name: characters.name })
		.from(characters)
		.where(eq(characters.projectId, projectId))
		.orderBy(asc(characters.createdAt));
	return {
		title:
			typeof titlePage === "string" && titlePage ? titlePage : project.name,
		format: project.format as FormatId,
		script,
		boards: boardSources,
		characters: characterRows,
	};
}

export function elementsOf(material: ProjectMaterial) {
	return scriptElements(material.script);
}

// Tokens left for the reading once the instructions, the messages, and room for the answer are
// taken out of the model's context length.
export async function budgetFor(
	model: ReaderModel,
	fixed: string,
): Promise<number> {
	const context = await model.contextLength();
	const answer = Math.min(4096, Math.floor(context / 4));
	return context - answer - estimateTokens(fixed);
}
