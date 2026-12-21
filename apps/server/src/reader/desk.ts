import { randomUUID } from "node:crypto";
import {
	boardDocName,
	type DescribeResponse,
	type TranscribeResponse,
} from "@scene/shared";
import { and, eq } from "drizzle-orm";
import * as Y from "yjs";
import type { AppDeps } from "../app";
import { boards, files } from "../db/schema";
import { ApiError, invalid, notFound } from "../errors";
import type { MediaInput } from "./model/types";
import { describeSystem, describeTask } from "./prompts/describe";
import { transcribeSystem, transcribeTask } from "./prompts/transcribe";
import type { ReaderRequest } from "./request";
import { recordUsage } from "./settings";

// Providers refuse much larger inputs, and reading a bigger file into memory is not worth it.
const MAX_MEDIA_BYTES = 25 * 1024 * 1024;

interface Item {
	type: string;
	fileId: string;
	fileName: string;
	x: number;
	y: number;
	w: number;
	h: number;
	order: number;
}

async function findItem(
	deps: AppDeps,
	projectId: string,
	boardId: string,
	itemId: string,
	type: "image" | "audio",
): Promise<{ item: Item; media: MediaInput }> {
	const [board] = await deps.db
		.select({ id: boards.id })
		.from(boards)
		.where(and(eq(boards.id, boardId), eq(boards.projectId, projectId)));
	if (!board) throw notFound();
	const doc = await deps.realtime.readDocument(boardDocName(boardId));
	const map = doc.getMap<Y.Map<unknown>>("items").get(itemId);
	if (!map) throw notFound();
	const item = map.toJSON() as Item;
	if (item.type !== type)
		throw invalid(
			`That item is not ${type === "image" ? "an image" : "audio"}`,
		);
	const [file] = await deps.db
		.select()
		.from(files)
		.where(and(eq(files.id, item.fileId), eq(files.projectId, projectId)));
	if (!file) throw notFound();
	if (!file.mime.startsWith(`${type}/`))
		throw invalid(`That file is not ${type}`);
	if (file.size > MAX_MEDIA_BYTES)
		throw invalid("That file is too large for the Reader");
	const bytes = new Uint8Array(
		await new Response(deps.storage.get(file.storageKey)).arrayBuffer(),
	);
	return { item, media: { data: bytes, mediaType: file.mime } };
}

async function changeBoard(
	deps: AppDeps,
	boardId: string,
	change: (items: Y.Map<Y.Map<unknown>>) => void,
) {
	const connection = await deps.realtime.hocuspocus.openDirectConnection(
		boardDocName(boardId),
	);
	try {
		await connection.transact((doc) =>
			change(doc.getMap<Y.Map<unknown>>("items")),
		);
	} finally {
		await connection.disconnect();
	}
}

export async function describeImage(
	deps: AppDeps,
	request: ReaderRequest,
	input: { boardId: string; itemId: string },
	signal: AbortSignal,
): Promise<DescribeResponse> {
	const { item, media } = await findItem(
		deps,
		request.projectId,
		input.boardId,
		input.itemId,
		"image",
	);
	const { text, usage } = await request.model.describeImage(
		{
			feature: "describe",
			system: describeSystem(),
			messages: [{ role: "user", content: describeTask(item.fileName) }],
			signal,
		},
		media,
	);
	await recordUsage(deps.db, {
		...request.usageEntry,
		feature: "describe",
		usage,
	});
	const description = text.trim();
	await changeBoard(deps, input.boardId, (items) => {
		const target = items.get(input.itemId);
		target?.set("description", description);
		target?.set("describedBy", "reader");
	});
	return { description };
}

const GAP = 60;
const TRANSCRIPT_SIZE = { w: 240, h: 160 };

export async function transcribeAudio(
	deps: AppDeps,
	request: ReaderRequest,
	input: { boardId: string; itemId: string },
	signal: AbortSignal,
): Promise<TranscribeResponse> {
	if (!request.transcriptionModel) {
		throw new ApiError(
			"reader_not_connected",
			"No transcription model is connected",
		);
	}
	const { item, media } = await findItem(
		deps,
		request.projectId,
		input.boardId,
		input.itemId,
		"audio",
	);
	const { text, usage } = await request.model.transcribe(
		{
			feature: "transcribe",
			system: transcribeSystem(),
			messages: [{ role: "user", content: transcribeTask(item.fileName) }],
			signal,
		},
		media,
		request.transcriptionModel,
	);
	await recordUsage(deps.db, {
		...request.usageEntry,
		model: request.transcriptionModel,
		feature: "transcribe",
		usage,
	});

	const transcriptItemId = randomUUID();
	const arrowId = randomUUID();
	await changeBoard(deps, input.boardId, (items) => {
		const audio =
			(items.get(input.itemId)?.toJSON() as Item | undefined) ?? item;
		const orders = [...items.values()]
			.map((entry) => Number(entry.get("order")))
			.filter((order) => order > audio.order)
			.sort((a, b) => a - b);
		const next = orders[0] ?? audio.order + 3;
		const step = (next - audio.order) / 3;
		const x = audio.x + audio.w + GAP;
		const y = audio.y;
		const from = {
			itemId: input.itemId,
			x: audio.x + audio.w,
			y: audio.y + audio.h / 2,
		};
		const to = { itemId: transcriptItemId, x, y: y + TRANSCRIPT_SIZE.h / 2 };
		const body = new Y.Text();
		body.insert(0, text.trim());
		const fields: [string, Record<string, unknown>][] = [
			[
				transcriptItemId,
				{
					type: "text",
					x,
					y,
					...TRANSCRIPT_SIZE,
					order: audio.order + step,
					characterId: null,
					text: body,
					source: "transcript",
					sourceItemId: input.itemId,
				},
			],
			[
				arrowId,
				{
					type: "arrow",
					x: Math.min(from.x, to.x),
					y: Math.min(from.y, to.y),
					w: Math.abs(to.x - from.x),
					h: Math.abs(to.y - from.y),
					order: audio.order + 2 * step,
					characterId: null,
					from,
					to,
					color: "Ink",
				},
			],
		];
		for (const [id, values] of fields) {
			const map = new Y.Map<unknown>();
			for (const [key, value] of Object.entries({ id, ...values }))
				map.set(key, value);
			items.set(id, map);
		}
	});
	return { transcriptItemId };
}
