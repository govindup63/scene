import { Readable } from "node:stream";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import {
	type PmDoc,
	pmToElements,
	type ScriptElement,
	serializeFountain,
	type TitlePage,
} from "@scene/script";
import {
	boardDocName,
	READER_NOTES_MAP,
	type ReaderAnchor,
	scriptDocName,
} from "@scene/shared";
import { ZipArchive } from "archiver";
import { asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { yXmlFragmentToProsemirrorJSON } from "y-prosemirror";
import type * as Y from "yjs";
import type { AppDeps } from "../app";
import { requireRole } from "../auth/require-role";
import { type AppEnv, requireUser } from "../auth/session";
import { boards, characters, files, projects } from "../db/schema";
import { notFound } from "../errors";
import { noteLineIndex, scriptLines } from "../reader/reading";

const TITLE_PAGE_KEYS = [
	"title",
	"credit",
	"authors",
	"source",
	"draftDate",
	"contact",
] as const;

// Keeps a name usable as one path segment inside the zip.
function safeName(name: string): string {
	const cleaned = name
		.replace(/[\\/\p{Cc}]/gu, "_")
		.replace(/^\.+$/, "_")
		.trim();
	return cleaned || "_";
}

function uniqueName(name: string, taken: Set<string>): string {
	let candidate = name;
	for (let n = 2; taken.has(candidate.toLowerCase()); n++) {
		candidate = `${name} (${n})`;
	}
	taken.add(candidate.toLowerCase());
	return candidate;
}

function titlePageOf(doc: Y.Doc): TitlePage {
	const map = doc.getMap<unknown>("titlePage");
	const titlePage: TitlePage = {};
	for (const key of TITLE_PAGE_KEYS) {
		const value = map.get(key);
		if (typeof value === "string" && value !== "") titlePage[key] = value;
	}
	return titlePage;
}

// Reader notes, written only when there are some, without their Yjs anchors, which mean nothing outside Scene; each says which scene
// its line is in, or that the line is gone.
function readerNotesOf(doc: Y.Doc, elements: ScriptElement[]) {
	const lines = scriptLines(elements);
	const notes = [...doc.getMap<Y.Map<unknown>>(READER_NOTES_MAP).values()].map(
		(map) => {
			const note = map.toJSON() as Record<string, unknown>;
			const anchor = note.anchor as ReaderAnchor;
			const index = noteLineIndex(doc, anchor, String(note.quote));
			return {
				id: note.id,
				kind: note.kind,
				text: note.text,
				quote: note.quote,
				status: note.status,
				askedBy: note.askedBy,
				createdAt: note.createdAt,
				sceneNumber:
					index === null ? null : (lines[index]?.sceneNumber ?? null),
				detached: index === null,
			};
		},
	);
	return notes.sort((a, b) =>
		String(a.createdAt).localeCompare(String(b.createdAt)),
	);
}

// Y.Map#toJSON turns each item's Y.Text into a plain string.
function boardItemsOf(doc: Y.Doc): Record<string, unknown>[] {
	const items = Object.values(doc.getMap("items").toJSON()) as Array<
		Record<string, unknown>
	>;
	return items.sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0));
}

export function archiveRoutes({ db, auth, realtime, storage }: AppDeps) {
	const routes = new Hono<AppEnv>();

	routes.get(
		"/projects/:id/archive",
		requireUser(auth),
		requireRole(db, "owner"),
		async (c) => {
			const projectId = c.get("projectId");
			const [project] = await db
				.select()
				.from(projects)
				.where(eq(projects.id, projectId));
			if (!project) throw notFound();

			const zip = new ZipArchive({ zlib: { level: 6 } });

			const script = await realtime.readDocument(scriptDocName(projectId));
			const titlePage = titlePageOf(script);
			const elements = pmToElements(
				yXmlFragmentToProsemirrorJSON(
					script.getXmlFragment("content"),
				) as PmDoc,
			);
			zip.append(serializeFountain({ titlePage, elements }), {
				name: "script.fountain",
			});
			zip.append(JSON.stringify(titlePage, null, 2), {
				name: "title-page.json",
			});
			const readerNotes = readerNotesOf(script, elements);
			if (readerNotes.length > 0) {
				zip.append(JSON.stringify(readerNotes, null, 2), {
					name: "reader-notes.json",
				});
			}

			const boardRows = await db
				.select()
				.from(boards)
				.where(eq(boards.projectId, projectId))
				.orderBy(asc(boards.position));
			const boardNames = new Set<string>();
			for (const board of boardRows) {
				const doc = await realtime.readDocument(boardDocName(board.id));
				const name = uniqueName(safeName(board.name), boardNames);
				const content = {
					id: board.id,
					name: board.name,
					items: boardItemsOf(doc),
				};
				zip.append(JSON.stringify(content, null, 2), {
					name: `boards/${name}.json`,
				});
			}

			const characterRows = await db
				.select({
					id: characters.id,
					name: characters.name,
					boardId: characters.boardId,
				})
				.from(characters)
				.where(eq(characters.projectId, projectId))
				.orderBy(asc(characters.createdAt));
			zip.append(JSON.stringify(characterRows, null, 2), {
				name: "characters.json",
			});

			const fileRows = await db
				.select()
				.from(files)
				.where(eq(files.projectId, projectId))
				.orderBy(asc(files.createdAt));
			for (const file of fileRows) {
				const bytes = Readable.fromWeb(
					storage.get(file.storageKey) as NodeReadableStream<Uint8Array>,
				);
				zip.append(bytes, { name: `files/${file.id}-${safeName(file.name)}` });
			}

			zip.finalize();
			const filename = `${safeName(project.name)}.zip`;
			return new Response(Readable.toWeb(zip) as ReadableStream, {
				headers: {
					"content-type": "application/zip",
					"content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
				},
			});
		},
	);

	return routes;
}
