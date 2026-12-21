import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { scriptedLog } from "../src/reader/model/scripted";
import type { Client } from "./helpers";
import {
	events,
	put,
	type ReaderEnv,
	readScriptText,
	SAMPLE,
	setupReader,
	writeBoardItems,
	writeScript,
} from "./reader-helpers";

let r: ReaderEnv;

afterEach(async () => {
	await r.env.close();
});

const anchor = { type: { client: 1, clock: 0 }, assoc: 0 };

function endpoints(r: ReaderEnv): [string, unknown][] {
	const base = `/api/projects/${r.projectId}/reader`;
	return [
		[
			`${base}/ask`,
			{ messages: [{ role: "user", content: "Where is the key?" }] },
		],
		[`${base}/notes`, { scope: "script" }],
		[
			`${base}/suggest`,
			{ mode: "alternatives", from: { anchor }, to: { anchor } },
		],
		[
			`${base}/interview`,
			{ characterId: "c", messages: [{ role: "user", content: "Hi" }] },
		],
		[`${base}/coverage`, {}],
		[`${base}/describe`, { boardId: r.deskId, itemId: "img" }],
		[`${base}/transcribe`, { boardId: r.deskId, itemId: "aud" }],
	];
}

async function codeOf(response: Response): Promise<string> {
	return ((await response.json()) as { error: { code: string } }).error.code;
}

describe("who may ask the Reader", () => {
	beforeEach(async () => {
		r = await setupReader();
		await writeScript(r.env, r.projectId);
	});

	it("refuses viewers, and hides the project from non-members and admins who are not members", async () => {
		const cases: [Client, number][] = [
			[r.viewer, 403],
			[r.stranger, 404],
			[r.admin, 404],
		];
		for (const [path, body] of endpoints(r)) {
			for (const [client, status] of cases) {
				expect(
					(await client.post(path, body)).status,
					`${client.name} ${path}`,
				).toBe(status);
			}
			expect((await r.env.request(path, { method: "POST" })).status).toBe(401);
		}
		expect(scriptedLog).toHaveLength(0);
	});

	it("lets editors and owners ask", async () => {
		const path = `/api/projects/${r.projectId}/reader/ask`;
		const body = { messages: [{ role: "user", content: "Where is the key?" }] };
		// Each answer is read to its end, so nothing is still being written when the test closes.
		for (const client of [r.editor, r.owner]) {
			const response = await client.post(path, body);
			expect(response.status).toBe(200);
			expect((await events(response)).at(-1)?.type).toBe("done");
		}
	});

	it("lets every member read the project's Reader state", async () => {
		for (const client of [r.viewer, r.editor, r.owner]) {
			expect(
				(await client.get(`/api/projects/${r.projectId}/reader`)).status,
			).toBe(200);
		}
	});
});

describe("nothing reaches the model unless the Reader is on", () => {
	it("refuses every request with no model connected", async () => {
		r = await setupReader({ connect: false });
		await writeScript(r.env, r.projectId);
		for (const [path, body] of endpoints(r)) {
			const response = await r.editor.post(path, body);
			expect(response.status, path).toBe(409);
			expect(await codeOf(response)).toBe("reader_not_connected");
		}
		expect(scriptedLog).toHaveLength(0);
	});

	it("refuses every request while the project's switch is off, and after it is turned off", async () => {
		r = await setupReader({ enable: false });
		await writeScript(r.env, r.projectId);
		await writeBoardItems(r.env, r.deskId, [
			{
				id: "img",
				type: "image",
				fileId: "f",
				fileName: "a.png",
				mime: "image/png",
			},
		]);
		for (const [path, body] of endpoints(r)) {
			const response = await r.editor.post(path, body);
			expect(response.status, path).toBe(409);
			expect(await codeOf(response)).toBe("reader_off");
		}
		expect(scriptedLog).toHaveLength(0);

		await put(r.owner, `/api/projects/${r.projectId}/reader`, {
			enabled: true,
		});
		const ask = endpoints(r)[0] as [string, unknown];
		expect((await r.editor.post(...ask)).status).toBe(200);
		const sent = scriptedLog.length;
		expect(sent).toBe(1);

		await put(r.owner, `/api/projects/${r.projectId}/reader`, {
			enabled: false,
		});
		for (const [path, body] of endpoints(r)) {
			expect((await r.editor.post(path, body)).status, path).toBe(409);
		}
		expect(scriptedLog).toHaveLength(sent);
		// Existing notes stay readable: the script document is untouched by the switch.
		expect(await readScriptText(r.env, r.projectId)).toContain(SAMPLE[0]?.[1]);
	});
});
