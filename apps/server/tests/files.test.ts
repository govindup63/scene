import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { FileResponse } from "@scene/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { files } from "../src/db/schema";
import {
	addMember,
	type Client,
	createProject,
	json,
	setup,
	type TestEnv,
} from "./helpers";

let env: TestEnv;
let asha: Client;
let ravi: Client;
let meera: Client;
let projectId: string;

// A 1x1 PNG.
const png: Uint8Array<ArrayBuffer> = Uint8Array.from(
	Buffer.from(
		"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
		"base64",
	),
);

beforeEach(async () => {
	env = await setup();
	asha = await env.signUp("Asha");
	ravi = await env.signUp("Ravi");
	meera = await env.signUp("Meera");
	projectId = await createProject(asha);
	await addMember(asha, projectId, ravi, "editor");
	await addMember(asha, projectId, meera, "viewer");
});

afterEach(async () => {
	await env.close();
});

function upload(
	client: Client,
	bytes: Uint8Array<ArrayBuffer>,
	name: string,
	type = "application/octet-stream",
) {
	const form = new FormData();
	form.append("file", new Blob([bytes], { type }), name);
	return client.request(`/api/projects/${projectId}/files`, {
		method: "POST",
		body: form,
	});
}

describe("upload", () => {
	it("stores a file and detects its type from the content", async () => {
		const response = await upload(ravi, png, "face.png", "text/html");
		expect(response.status).toBe(201);
		const { file } = await json<FileResponse>(response);
		expect(file).toEqual({
			id: expect.any(String),
			name: "face.png",
			mime: "image/png",
			size: png.length,
			url: `/api/files/${file.id}`,
		});
	});

	it("keeps unknown content as an octet-stream attachment", async () => {
		const bytes = new Uint8Array([1, 2, 3, 4, 5, 250, 251, 0]);
		const { file } = await json<FileResponse>(
			await upload(ravi, bytes, "notes.bin"),
		);
		expect(file.mime).toBe("application/octet-stream");
		const download = await meera.get(file.url);
		expect(download.headers.get("content-disposition")).toMatch(/^attachment/);
	});

	it("refuses viewers and requests without a file", async () => {
		expect((await upload(meera, png, "face.png")).status).toBe(403);
		const empty = await ravi.request(`/api/projects/${projectId}/files`, {
			method: "POST",
			body: new FormData(),
		});
		expect(empty.status).toBe(400);
	});

	it("refuses a file over the limit with 413 and keeps nothing", async () => {
		await asha.patch("/api/admin/settings", { maxUploadBytes: 100 });
		const response = await upload(ravi, new Uint8Array(200), "big.bin");
		expect(response.status).toBe(413);
		expect(await response.json()).toEqual({
			error: { code: "file_too_large", message: expect.any(String) },
			maxBytes: 100,
		});
		expect(await env.handle.db.select().from(files)).toEqual([]);
	});

	it("says the disk is full when the file cannot be written, and keeps nothing", async () => {
		const put = env.scene.storage.put;
		vi.spyOn(env.scene.storage, "put").mockImplementation(
			async (key, bytes) => {
				await put(key, bytes.subarray(0, 1));
				throw Object.assign(new Error("no space left on device"), {
					code: "ENOSPC",
				});
			},
		);
		const response = await upload(ravi, png, "face.png");
		expect(response.status).toBe(507);
		expect(await response.json()).toEqual({
			error: {
				code: "storage_full",
				message: expect.stringMatching(/out of disk space/),
			},
		});
		expect(await env.handle.db.select().from(files)).toEqual([]);
		const folder = join(env.config.dataDir, "files", projectId);
		expect(existsSync(folder) ? readdirSync(folder) : []).toEqual([]);
	});
});

describe("download", () => {
	it("serves bytes to members inline for images", async () => {
		const { file } = await json<FileResponse>(
			await upload(ravi, png, "face.png"),
		);
		const response = await meera.get(file.url);
		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toBe("image/png");
		expect(response.headers.get("content-disposition")).not.toMatch(
			/^attachment/,
		);
		expect(response.headers.get("accept-ranges")).toBe("bytes");
		expect(new Uint8Array(await response.arrayBuffer())).toEqual(png);
	});

	it("hides files from non-members and anonymous callers", async () => {
		const stranger = await env.signUp("Stranger");
		const { file } = await json<FileResponse>(
			await upload(ravi, png, "face.png"),
		);
		expect((await stranger.get(file.url)).status).toBe(404);
		expect((await env.request(file.url)).status).toBe(401);
		expect((await meera.get("/api/files/unknown")).status).toBe(404);
	});

	it("supports byte ranges", async () => {
		const { file } = await json<FileResponse>(
			await upload(ravi, png, "face.png"),
		);
		const partial = await meera.request(file.url, {
			headers: { range: "bytes=2-5" },
		});
		expect(partial.status).toBe(206);
		expect(partial.headers.get("content-range")).toBe(
			`bytes 2-5/${png.length}`,
		);
		expect(new Uint8Array(await partial.arrayBuffer())).toEqual(
			png.slice(2, 6),
		);

		const tail = await meera.request(file.url, {
			headers: { range: "bytes=-4" },
		});
		expect(new Uint8Array(await tail.arrayBuffer())).toEqual(png.slice(-4));

		const outside = await meera.request(file.url, {
			headers: { range: "bytes=5000-" },
		});
		expect(outside.status).toBe(416);
		expect(outside.headers.get("content-range")).toBe(`bytes */${png.length}`);
	});

	it("removes the bytes when the project is deleted", async () => {
		await upload(ravi, png, "face.png");
		const folder = join(env.config.dataDir, "files", projectId);
		expect(existsSync(folder)).toBe(true);
		await asha.del(`/api/projects/${projectId}`, { confirmName: "Film" });
		expect(existsSync(folder)).toBe(false);
	});
});
