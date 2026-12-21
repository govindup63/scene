import {
	boardDocName,
	type DescribeResponse,
	type FileResponse,
	type TranscribeResponse,
} from "@scene/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type * as Y from "yjs";
import { scriptedLog } from "../src/reader/model/scripted";
import { json } from "./helpers";
import {
	events,
	put,
	type ReaderEnv,
	readScriptText,
	setupReader,
	textOf,
	writeBoardItems,
	writeScript,
} from "./reader-helpers";

let r: ReaderEnv;

const png = Uint8Array.from(
	Buffer.from(
		"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
		"base64",
	),
);

function wav(): Uint8Array {
	const samples = 800;
	const buffer = Buffer.alloc(44 + samples * 2);
	buffer.write("RIFF", 0);
	buffer.writeUInt32LE(36 + samples * 2, 4);
	buffer.write("WAVE", 8);
	buffer.write("fmt ", 12);
	buffer.writeUInt32LE(16, 16);
	buffer.writeUInt16LE(1, 20);
	buffer.writeUInt16LE(1, 22);
	buffer.writeUInt32LE(8000, 24);
	buffer.writeUInt32LE(16000, 28);
	buffer.writeUInt16LE(2, 32);
	buffer.writeUInt16LE(16, 34);
	buffer.write("data", 36);
	buffer.writeUInt32LE(samples * 2, 40);
	return new Uint8Array(buffer);
}

async function upload(
	bytes: Uint8Array,
	name: string,
): Promise<FileResponse["file"]> {
	const form = new FormData();
	form.append("file", new Blob([new Uint8Array(bytes)]), name);
	const response = await r.editor.request(
		`/api/projects/${r.projectId}/files`,
		{
			method: "POST",
			body: form,
		},
	);
	if (response.status !== 201)
		throw new Error(`upload failed: ${response.status}`);
	return (await json<FileResponse>(response)).file;
}

async function board(): Promise<Y.Map<Y.Map<unknown>>> {
	const doc = await r.env.scene.realtime.readDocument(boardDocName(r.deskId));
	return doc.getMap<Y.Map<unknown>>("items");
}

beforeEach(async () => {
	r = await setupReader();
	await writeScript(r.env, r.projectId);
	const image = await upload(png, "lighthouse.png");
	const audio = await upload(wav(), "memo.wav");
	await writeBoardItems(r.env, r.deskId, [
		{
			id: "img",
			type: "image",
			fileId: image.id,
			fileName: image.name,
			mime: image.mime,
		},
		{
			id: "aud",
			type: "audio",
			fileId: audio.id,
			fileName: audio.name,
			mime: audio.mime,
			x: 100,
			y: 200,
			w: 240,
			h: 264,
		},
		{ id: "note", type: "text", text: "Just a note." },
	]);
	scriptedLog.length = 0;
});

afterEach(async () => {
	await r.env.close();
});

describe("describing an image", () => {
	it("sends the image to the model and saves the description with the item", async () => {
		const before = await readScriptText(r.env, r.projectId);
		const response = await r.editor.post(
			`/api/projects/${r.projectId}/reader/describe`,
			{
				boardId: r.deskId,
				itemId: "img",
			},
		);
		expect(response.status).toBe(200);
		const { description } = await json<DescribeResponse>(response);
		expect(description).toBe(`A picture (image/png, ${png.byteLength} bytes).`);
		expect(scriptedLog[0]?.media).toEqual({
			mediaType: "image/png",
			bytes: png.byteLength,
		});
		const item = (await board()).get("img");
		expect(item?.get("description")).toBe(description);
		expect(item?.get("describedBy")).toBe("reader");
		expect(await readScriptText(r.env, r.projectId)).toBe(before);

		// Once described, the Reader can find the image by what it shows.
		const list = await events(
			await r.editor.post(`/api/projects/${r.projectId}/reader/ask`, {
				messages: [{ role: "user", content: "Which reference is a picture?" }],
			}),
		);
		expect(list[0]).toMatchObject({ type: "read", images: 1 });
		expect(list.find((event) => event.type === "ref")).toMatchObject({
			ref: { kind: "board", itemId: "img" },
		});
	});

	it("uses the writer's edit of a description afterwards", async () => {
		await writeBoardItems(r.env, r.deskId, [
			{
				id: "img2",
				type: "image",
				fileId: "x",
				fileName: "a.png",
				mime: "image/png",
				description: "A red umbrella.",
				describedBy: "writer",
			},
		]);
		const list = await events(
			await r.editor.post(`/api/projects/${r.projectId}/reader/ask`, {
				messages: [{ role: "user", content: "Where is the umbrella?" }],
			}),
		);
		expect(textOf(list)).toBe("It is in .");
	});

	it("only describes images that are on the project's boards", async () => {
		const post = (body: unknown) =>
			r.editor.post(`/api/projects/${r.projectId}/reader/describe`, body);
		expect((await post({ boardId: r.deskId, itemId: "missing" })).status).toBe(
			404,
		);
		expect((await post({ boardId: "nope", itemId: "img" })).status).toBe(404);
		expect((await post({ boardId: r.deskId, itemId: "note" })).status).toBe(
			400,
		);
	});
});

describe("transcribing audio", () => {
	it("is refused when no transcription model is chosen", async () => {
		await put(r.admin, "/api/admin/reader", {
			kind: "scripted",
			transcriptionModel: null,
		});
		const response = await r.editor.post(
			`/api/projects/${r.projectId}/reader/transcribe`,
			{
				boardId: r.deskId,
				itemId: "aud",
			},
		);
		expect(response.status).toBe(409);
		expect(scriptedLog).toHaveLength(0);
	});

	it("adds the transcript as a note beside the audio, joined by an arrow", async () => {
		await put(r.admin, "/api/admin/reader", {
			kind: "scripted",
			transcriptionModel: "scripted",
		});
		const response = await r.editor.post(
			`/api/projects/${r.projectId}/reader/transcribe`,
			{
				boardId: r.deskId,
				itemId: "aud",
			},
		);
		expect(response.status).toBe(200);
		const { transcriptItemId } = await json<TranscribeResponse>(response);
		expect(scriptedLog[0]?.media?.mediaType).toMatch(/^audio\//);
		const items = await board();
		const transcript = items.get(transcriptItemId)?.toJSON();
		expect(transcript).toMatchObject({
			type: "text",
			source: "transcript",
			sourceItemId: "aud",
			text: expect.stringMatching(
				/^Transcript of \d+ bytes of audio\/.+ audio\.$/,
			),
		});
		expect(Number(transcript?.x)).toBeGreaterThan(100 + 240);
		const arrows = [...items.values()]
			.map((item) => item.toJSON())
			.filter((item) => item.type === "arrow");
		expect(arrows).toHaveLength(1);
		expect(arrows[0]?.from.itemId).toBe("aud");
		expect(arrows[0]?.to.itemId).toBe(transcriptItemId);
	});
});
