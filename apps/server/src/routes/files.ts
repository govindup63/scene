import { randomUUID } from "node:crypto";
import type { FileInfo, FileResponse } from "@scene/shared";
import { eq } from "drizzle-orm";
import { fileTypeFromBuffer } from "file-type";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { AppDeps } from "../app";
import { type ProjectResolver, requireRole } from "../auth/require-role";
import { type AppEnv, requireUser } from "../auth/session";
import { files } from "../db/schema";
import { ApiError, errorBody, invalid, notFound } from "../errors";
import { getSettings } from "../settings";

// Room for the multipart boundaries and headers around the file itself.
const MULTIPART_OVERHEAD = 64 * 1024;

function tooLarge(maxBytes: number): ApiError {
	return new ApiError(
		"file_too_large",
		`Files can be at most ${maxBytes} bytes on this instance`,
		{ maxBytes },
	);
}

function toFileInfo(row: typeof files.$inferSelect): FileInfo {
	return {
		id: row.id,
		name: row.name,
		mime: row.mime,
		size: row.size,
		url: `/api/files/${row.id}`,
	};
}

// SVG can carry script, so only raster images and audio are shown inline.
function isInline(mime: string): boolean {
	return (
		(mime.startsWith("image/") && mime !== "image/svg+xml") ||
		mime.startsWith("audio/")
	);
}

type Range = { start: number; end: number };

function parseRange(
	header: string,
	size: number,
): Range | "unsatisfiable" | null {
	const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
	if (!match) return null;
	const [, from = "", to = ""] = match;
	if (from === "" && to === "") return null;
	if (from === "") {
		const length = Number(to);
		if (length === 0 || size === 0) return "unsatisfiable";
		return { start: Math.max(0, size - length), end: size - 1 };
	}
	const start = Number(from);
	const end = to === "" ? size - 1 : Math.min(Number(to), size - 1);
	if (start >= size || start > end) return "unsatisfiable";
	return { start, end };
}

export function fileRoutes({ db, auth, storage }: AppDeps) {
	const routes = new Hono<AppEnv>();
	const signedIn = requireUser(auth);

	const fileProject: ProjectResolver = async (c) => {
		const [row] = await db
			.select({ projectId: files.projectId })
			.from(files)
			.where(eq(files.id, c.req.param("fileId") ?? ""));
		return row?.projectId ?? null;
	};

	routes.post(
		"/projects/:id/files",
		signedIn,
		requireRole(db, "editor"),
		async (c, next) => {
			const { maxUploadBytes } = await getSettings(db);
			return bodyLimit({
				maxSize: maxUploadBytes + MULTIPART_OVERHEAD,
				onError: (c) => c.json(errorBody(tooLarge(maxUploadBytes)), 413),
			})(c, next);
		},
		async (c) => {
			const { maxUploadBytes } = await getSettings(db);
			const form = await c.req.formData().catch(() => {
				throw invalid("Send the file as multipart/form-data");
			});
			const file = form.get("file");
			if (!(file instanceof File)) throw invalid("The request has no file");
			if (file.size > maxUploadBytes) throw tooLarge(maxUploadBytes);

			const bytes = new Uint8Array(await file.arrayBuffer());
			const detected = await fileTypeFromBuffer(bytes);
			const projectId = c.get("projectId");
			const id = randomUUID();
			const storageKey = `${projectId}/${id}`;
			try {
				await storage.put(storageKey, bytes);
			} catch (error) {
				await storage.remove(storageKey);
				const code = (error as NodeJS.ErrnoException).code;
				if (code === "ENOSPC" || code === "EDQUOT") {
					throw new ApiError(
						"storage_full",
						"The server is out of disk space, so the file was not saved. Ask the person who runs this Scene to free some space.",
					);
				}
				throw error;
			}
			const [row] = await db
				.insert(files)
				.values({
					id,
					projectId,
					name: file.name || "file",
					mime: detected?.mime ?? "application/octet-stream",
					size: bytes.length,
					storageKey,
					uploadedBy: c.get("user").id,
				})
				.returning();
			if (!row) throw new Error("file insert returned nothing");
			const body: FileResponse = { file: toFileInfo(row) };
			return c.json(body, 201);
		},
	);

	routes.get(
		"/files/:fileId",
		signedIn,
		requireRole(db, "viewer", fileProject),
		async (c) => {
			const [row] = await db
				.select()
				.from(files)
				.where(eq(files.id, c.req.param("fileId")));
			if (!row) throw notFound();

			const headers = new Headers({
				"content-type": row.mime,
				"accept-ranges": "bytes",
				"x-content-type-options": "nosniff",
				"content-disposition": `${isInline(row.mime) ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(row.name)}`,
			});
			const rangeHeader = c.req.header("range");
			const range = rangeHeader ? parseRange(rangeHeader, row.size) : null;
			if (range === "unsatisfiable") {
				headers.set("content-range", `bytes */${row.size}`);
				return new Response(null, { status: 416, headers });
			}
			if (range) {
				headers.set(
					"content-range",
					`bytes ${range.start}-${range.end}/${row.size}`,
				);
				headers.set("content-length", String(range.end - range.start + 1));
				return new Response(storage.get(row.storageKey, range), {
					status: 206,
					headers,
				});
			}
			headers.set("content-length", String(row.size));
			return new Response(storage.get(row.storageKey), {
				status: 200,
				headers,
			});
		},
	);

	return routes;
}
