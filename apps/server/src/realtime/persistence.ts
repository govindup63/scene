import { parseDocName } from "@scene/shared";
import { eq } from "drizzle-orm";
import type { Db } from "../db/client";
import { boards, projects, ydocs } from "../db/schema";

// The project a document belongs to, or null when the document name is invalid or its project or
// board no longer exists.
export async function projectOfDoc(
	db: Db,
	documentName: string,
): Promise<string | null> {
	const parsed = parseDocName(documentName);
	if (!parsed) return null;
	if (parsed.kind === "script") {
		const [row] = await db
			.select({ id: projects.id })
			.from(projects)
			.where(eq(projects.id, parsed.id));
		return row?.id ?? null;
	}
	const [row] = await db
		.select({ projectId: boards.projectId })
		.from(boards)
		.where(eq(boards.id, parsed.id));
	return row?.projectId ?? null;
}

export async function loadDocState(
	db: Db,
	documentName: string,
): Promise<Uint8Array | null> {
	const [row] = await db
		.select({ data: ydocs.data })
		.from(ydocs)
		.where(eq(ydocs.name, documentName));
	return row ? new Uint8Array(row.data) : null;
}

export async function storeDocState(
	db: Db,
	documentName: string,
	state: Uint8Array,
): Promise<void> {
	const projectId = await projectOfDoc(db, documentName);
	// The project or board was deleted while the document was open; nothing to keep.
	if (!projectId) return;
	const now = new Date();
	await db
		.insert(ydocs)
		.values({ name: documentName, projectId, data: state, updatedAt: now })
		.onConflictDoUpdate({
			target: ydocs.name,
			set: { data: state, updatedAt: now },
		});
	await db
		.update(projects)
		.set({ updatedAt: now })
		.where(eq(projects.id, projectId));
}

export async function deleteDocState(
	db: Db,
	documentName: string,
): Promise<void> {
	await db.delete(ydocs).where(eq(ydocs.name, documentName));
}
