import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type {
	AdminReaderSettings,
	ProjectReaderState,
	ReaderConnectionTest,
	ReaderInstanceState,
	ReaderModelsResponse,
	ReaderUsageResponse,
} from "@scene/shared";
import { eq, sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { loadConfig } from "../src/config";
import { readerSettings, readerUsage } from "../src/db/schema";
import { decryptKey, encryptKey } from "../src/reader/crypto";
import { scriptedLog } from "../src/reader/model/scripted";
import { connect, json, setup, startServer, waitFor } from "./helpers";
import {
	events,
	put,
	type ReaderEnv,
	setupReader,
	writeScript,
} from "./reader-helpers";

let r: ReaderEnv;

afterEach(async () => {
	vi.restoreAllMocks();
	await r?.env.close();
});

const KEY = "sk-or-v1-TEST-NOT-A-REAL-KEY";

describe("the instance secret encrypts the key", () => {
	it("round-trips and never stores the key in the clear", () => {
		const stored = encryptKey("instance-secret", KEY);
		expect(stored).not.toContain(KEY);
		expect(stored).not.toContain("-KEY");
		expect(decryptKey("instance-secret", stored)).toBe(KEY);
		expect(encryptKey("instance-secret", KEY)).not.toBe(stored);
		expect(() => decryptKey("another-secret", stored)).toThrow();
	});
});

describe("SCENE_READER_SCRIPTED", () => {
	it("is off unless set to 1", async () => {
		const dir = await mkdtemp(join(tmpdir(), "scene-config-"));
		expect((await loadConfig({ DATA_DIR: dir })).readerScripted).toBe(false);
		expect(
			(await loadConfig({ DATA_DIR: dir, SCENE_READER_SCRIPTED: "1" }))
				.readerScripted,
		).toBe(true);
		await rm(dir, { recursive: true, force: true });
	});

	it("is required to connect the scripted model", async () => {
		const env = await setup();
		const admin = await env.signUp("Admin");
		const response = await put(admin, "/api/admin/reader", {
			kind: "scripted",
			model: "scripted",
		});
		expect(response.status).toBe(400);
		// The admin page is told, so it does not offer what the server would refuse.
		expect(
			(await json<AdminReaderSettings>(await admin.get("/api/admin/reader")))
				.scriptedAllowed,
		).toBe(false);
		await env.close();
	});
});

describe("admin connection", () => {
	it("starts disconnected and only admins can see or change it", async () => {
		r = await setupReader({ connect: false });
		const state = await json<ReaderInstanceState>(
			await r.owner.get("/api/reader"),
		);
		expect(state).toEqual({
			connected: false,
			providerLabel: null,
			model: null,
			transcription: false,
			images: false,
		});
		expect((await r.env.request("/api/reader")).status).toBe(401);
		for (const path of [
			"/api/admin/reader",
			"/api/admin/reader/usage",
			"/api/admin/reader/models",
		]) {
			expect((await r.owner.get(path)).status).toBe(403);
		}
		expect((await r.owner.post("/api/admin/reader/test")).status).toBe(403);
		expect(
			(await put(r.owner, "/api/admin/reader", { kind: null })).status,
		).toBe(403);
		const admin = await json<AdminReaderSettings>(
			await r.admin.get("/api/admin/reader"),
		);
		expect(admin).toEqual({
			kind: null,
			baseUrl: null,
			model: null,
			keyLast4: null,
			transcriptionModel: null,
			monthlyTokenLimit: null,
			lastTest: null,
			scriptedAllowed: true,
			keyUnreadable: false,
		});
	});

	it("saves an OpenRouter key encrypted, shows only its last four, and never logs it", async () => {
		r = await setupReader({ connect: false });
		const logs: string[] = [];
		for (const level of ["log", "error", "warn", "info"] as const) {
			vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
				logs.push(args.map(String).join(" "));
			});
		}
		const saved = await put(r.admin, "/api/admin/reader", {
			kind: "openrouter",
			apiKey: KEY,
			model: "anthropic/claude-sonnet-5.5",
			monthlyTokenLimit: 500000,
		});
		const savedText = await saved.text();
		expect(saved.status).toBe(200);
		expect(savedText).not.toContain("NOT-A-REAL");
		const body = JSON.parse(savedText) as AdminReaderSettings;
		expect(body.keyLast4).toBe("-KEY");
		expect(body.kind).toBe("openrouter");
		expect(body.baseUrl).toBeNull();
		expect(body.monthlyTokenLimit).toBe(500000);

		const [row] = await r.env.handle.db.select().from(readerSettings);
		expect(row?.apiKeyEncrypted).toBeTruthy();
		expect(row?.apiKeyEncrypted).not.toContain(KEY);

		for (const path of ["/api/reader", "/api/admin/reader"]) {
			expect(await (await r.admin.get(path)).text()).not.toContain(
				"NOT-A-REAL",
			);
		}
		const project = await r.owner.get(`/api/projects/${r.projectId}/reader`);
		expect(await project.text()).not.toContain("NOT-A-REAL");

		// Saving without a key keeps the saved one.
		const kept = await json<AdminReaderSettings>(
			await put(r.admin, "/api/admin/reader", {
				kind: "openrouter",
				model: "openai/gpt-6",
			}),
		);
		expect(kept.keyLast4).toBe("-KEY");
		expect(kept.model).toBe("openai/gpt-6");

		// The connection test fails without a network here; the key must not leak into the result.
		const failing = vi
			.spyOn(globalThis, "fetch")
			.mockRejectedValue(new Error(`connect ECONNREFUSED with ${KEY}`));
		const test = await r.admin.post("/api/admin/reader/test");
		const testText = await test.text();
		expect(testText).not.toContain("NOT-A-REAL");
		expect((JSON.parse(testText) as ReaderConnectionTest).ok).toBe(false);
		failing.mockRestore();
		expect(logs.join("\n")).not.toContain("NOT-A-REAL");

		const listed = vi
			.spyOn(globalThis, "fetch")
			.mockResolvedValue(Response.json({ data: [] }));
		const state = await json<ReaderInstanceState>(
			await r.owner.get("/api/reader"),
		);
		listed.mockRestore();
		expect(state).toEqual({
			connected: true,
			providerLabel: "OpenRouter",
			model: "openai/gpt-6",
			transcription: false,
			images: true,
		});
	});

	it("requires a key for OpenRouter and an address for an OpenAI-compatible server", async () => {
		r = await setupReader({ connect: false });
		expect(
			(
				await put(r.admin, "/api/admin/reader", {
					kind: "openrouter",
					model: "x",
				})
			).status,
		).toBe(400);
		expect(
			(
				await put(r.admin, "/api/admin/reader", {
					kind: "openai_compatible",
					model: "llama",
				})
			).status,
		).toBe(400);
		const local = await json<AdminReaderSettings>(
			await put(r.admin, "/api/admin/reader", {
				kind: "openai_compatible",
				baseUrl: "http://192.168.1.20:11434/v1",
				model: "llama",
			}),
		);
		expect(local.keyLast4).toBeNull();
		const state = await json<ProjectReaderState>(
			await r.owner.get(`/api/projects/${r.projectId}/reader`),
		);
		expect(state.providerLabel).toBe("192.168.1.20");
		expect(state.destination).toBe("the model at 192.168.1.20");
	});

	it("disconnecting deletes the key", async () => {
		r = await setupReader({ connect: false });
		await put(r.admin, "/api/admin/reader", {
			kind: "openrouter",
			apiKey: KEY,
			model: "m",
		});
		const cleared = await json<AdminReaderSettings>(
			await put(r.admin, "/api/admin/reader", { kind: null }),
		);
		expect(cleared.kind).toBeNull();
		expect(cleared.keyLast4).toBeNull();
		const [row] = await r.env.handle.db.select().from(readerSettings);
		expect(row?.apiKeyEncrypted).toBeNull();
		expect(
			(await json<ReaderInstanceState>(await r.owner.get("/api/reader")))
				.connected,
		).toBe(false);
	});

	it("tests the connection with one small request and records the result", async () => {
		r = await setupReader();
		const result = await json<ReaderConnectionTest>(
			await r.admin.post("/api/admin/reader/test"),
		);
		expect(result.ok).toBe(true);
		expect(scriptedLog.map((call) => call.feature)).toEqual(["test"]);
		const admin = await json<AdminReaderSettings>(
			await r.admin.get("/api/admin/reader"),
		);
		expect(admin.lastTest?.ok).toBe(true);
		expect(admin.lastTest?.message).toBe(result.message);
		const usage = await r.env.handle.db.select().from(readerUsage);
		expect(usage).toHaveLength(1);
		expect(usage[0]?.projectId).toBeNull();
	});

	it("lists the provider's models", async () => {
		r = await setupReader();
		const { models } = await json<ReaderModelsResponse>(
			await r.admin.get("/api/admin/reader/models"),
		);
		expect(models.map((model) => model.id)).toContain("scripted");
		expect(models.find((model) => model.id === "scripted-small")).toMatchObject(
			{
				contextLength: 4000,
			},
		);
	});

	it("reads OpenRouter's model list", async () => {
		r = await setupReader({ connect: false });
		await put(r.admin, "/api/admin/reader", {
			kind: "openrouter",
			apiKey: KEY,
			model: "m",
		});
		const fetched = vi.spyOn(globalThis, "fetch").mockResolvedValue(
			Response.json({
				data: [
					{
						id: "anthropic/claude-sonnet-5.5",
						name: "Claude Sonnet 5.5",
						context_length: 1000000,
						architecture: { input_modalities: ["text", "image"] },
					},
					{
						id: "google/gemini-4-flash",
						name: "Gemini 4 Flash",
						context_length: 2000000,
						architecture: { input_modalities: ["text", "image", "audio"] },
					},
				],
			}),
		);
		const { models } = await json<ReaderModelsResponse>(
			await r.admin.get("/api/admin/reader/models"),
		);
		expect(String(fetched.mock.calls[0]?.[0])).toBe(
			"https://openrouter.ai/api/v1/models",
		);
		expect(models).toEqual([
			{
				id: "anthropic/claude-sonnet-5.5",
				name: "Claude Sonnet 5.5",
				contextLength: 1000000,
				acceptsImages: true,
				acceptsAudio: false,
			},
			{
				id: "google/gemini-4-flash",
				name: "Gemini 4 Flash",
				contextLength: 2000000,
				acceptsImages: true,
				acceptsAudio: true,
			},
		]);
	});
});

describe("a model that cannot read images", () => {
	it("is reported, so Describe is not offered", async () => {
		r = await setupReader();
		vi.spyOn(globalThis, "fetch").mockResolvedValue(
			Response.json({
				data: [
					{
						id: "text/only",
						name: "Text only",
						context_length: 100000,
						architecture: { input_modalities: ["text"] },
					},
				],
			}),
		);
		await put(r.admin, "/api/admin/reader", {
			kind: "openrouter",
			apiKey: KEY,
			model: "text/only",
		});
		expect(
			(await json<ReaderInstanceState>(await r.owner.get("/api/reader")))
				.images,
		).toBe(false);
		expect(
			(
				await json<ProjectReaderState>(
					await r.editor.get(`/api/projects/${r.projectId}/reader`),
				)
			).images,
		).toBe(false);
	});

	it("is not assumed of a server that does not say", async () => {
		r = await setupReader();
		vi.spyOn(globalThis, "fetch").mockResolvedValue(
			Response.json({ data: [{ id: "llama" }] }),
		);
		await put(r.admin, "/api/admin/reader", {
			kind: "openai_compatible",
			baseUrl: "http://192.168.1.20:11434/v1",
			model: "llama",
		});
		const { models } = await json<ReaderModelsResponse>(
			await r.admin.get("/api/admin/reader/models"),
		);
		expect(models[0]?.acceptsImages).toBeNull();
		expect(
			(await json<ReaderInstanceState>(await r.owner.get("/api/reader")))
				.images,
		).toBe(true);
	});
});

describe("a saved key that the instance secret can no longer read", () => {
	it("counts as not connected, tells the admin, and fails no request", async () => {
		r = await setupReader();
		await put(r.admin, "/api/admin/reader", {
			kind: "openrouter",
			apiKey: KEY,
			model: "anthropic/claude-sonnet-5.5",
		});
		// What a changed AUTH_SECRET leaves behind: a key sealed with another secret.
		await r.env.handle.db
			.update(readerSettings)
			.set({ apiKeyEncrypted: encryptKey("the-old-secret", KEY) });

		const admin = await json<AdminReaderSettings>(
			await r.admin.get("/api/admin/reader"),
		);
		expect(admin.keyUnreadable).toBe(true);
		expect(admin.keyLast4).toBe("-KEY");
		expect(
			await json<ReaderInstanceState>(await r.owner.get("/api/reader")),
		).toMatchObject({ connected: false, providerLabel: null, model: null });
		const state = await json<ProjectReaderState>(
			await r.editor.get(`/api/projects/${r.projectId}/reader`),
		);
		expect(state.connected).toBe(false);
		expect(state.canUse).toBe(false);

		const asked = await r.editor.post(
			`/api/projects/${r.projectId}/reader/ask`,
			{ messages: [{ role: "user", content: "Where is the key?" }] },
		);
		expect(asked.status).toBe(409);
		expect(
			((await asked.json()) as { error: { code: string } }).error.code,
		).toBe("reader_not_connected");

		const test = await json<ReaderConnectionTest>(
			await r.admin.post("/api/admin/reader/test"),
		);
		expect(test.ok).toBe(false);
		expect(test.message).toMatch(/can no longer be read/);

		// Entering the key again connects it.
		const fixed = await json<AdminReaderSettings>(
			await put(r.admin, "/api/admin/reader", {
				kind: "openrouter",
				apiKey: KEY,
			}),
		);
		expect(fixed.keyUnreadable).toBe(false);
		vi.spyOn(globalThis, "fetch").mockResolvedValue(
			Response.json({ data: [] }),
		);
		expect(
			(await json<ReaderInstanceState>(await r.owner.get("/api/reader")))
				.connected,
		).toBe(true);
	});
});

describe("the project switch", () => {
	it("is off by default and only owners can turn it on", async () => {
		r = await setupReader({ enable: false });
		const path = `/api/projects/${r.projectId}/reader`;
		const initial = await json<ProjectReaderState>(await r.viewer.get(path));
		expect(initial).toEqual({
			connected: true,
			enabled: false,
			canUse: false,
			providerLabel: "Scripted",
			model: "scripted",
			destination: "the scripted stand-in model on this server",
			transcription: true,
			images: true,
			enabledBy: null,
		});
		expect((await r.stranger.get(path)).status).toBe(404);
		expect((await r.admin.get(path)).status).toBe(404);
		expect((await put(r.editor, path, { enabled: true })).status).toBe(403);
		expect((await put(r.viewer, path, { enabled: true })).status).toBe(403);
		expect((await put(r.stranger, path, { enabled: true })).status).toBe(404);

		const on = await json<ProjectReaderState>(
			await put(r.owner, path, { enabled: true }),
		);
		expect(on.enabled).toBe(true);
		expect(on.canUse).toBe(true);
		expect(on.enabledBy).toEqual({ name: "Asha" });
		expect(
			(await json<ProjectReaderState>(await r.editor.get(path))).canUse,
		).toBe(true);
		expect(
			(await json<ProjectReaderState>(await r.viewer.get(path))).canUse,
		).toBe(false);

		const other = (await (
			await r.owner.post("/api/projects", {
				name: "Other",
				format: "film",
			})
		).json()) as { project: { id: string } };
		expect(
			(
				await json<ProjectReaderState>(
					await r.owner.get(`/api/projects/${other.project.id}/reader`),
				)
			).enabled,
		).toBe(false);
	});

	it("cannot be turned on with no model connected", async () => {
		r = await setupReader({ connect: false });
		const response = await put(r.owner, `/api/projects/${r.projectId}/reader`, {
			enabled: true,
		});
		expect(response.status).toBe(409);
		expect(
			((await response.json()) as { error: { code: string } }).error.code,
		).toBe("reader_not_connected");
	});

	it("tells open documents when it changes", async () => {
		r = await setupReader({ enable: false });
		await writeScript(r.env, r.projectId);
		const running = await startServer(r.env);
		const received: string[] = [];
		const provider = connect(
			running,
			`script.${r.projectId}`,
			r.editor.cookie,
			new Y.Doc(),
		);
		provider.on("stateless", ({ payload }: { payload: string }) =>
			received.push(payload),
		);
		await waitFor(() => provider.isSynced);
		await put(r.owner, `/api/projects/${r.projectId}/reader`, {
			enabled: true,
		});
		await waitFor(() => received.includes('{"type":"reader-changed"}'));
		provider.destroy();
		await running.stop();
	});
});

describe("usage and the monthly limit", () => {
	it("totals usage by month and refuses requests once the limit is reached", async () => {
		r = await setupReader();
		await writeScript(r.env, r.projectId);
		const ask = () =>
			r.editor.post(`/api/projects/${r.projectId}/reader/ask`, {
				messages: [{ role: "user", content: "Where is the key?" }],
			});
		expect(await events(await ask())).toContainEqual(
			expect.objectContaining({ type: "done" }),
		);
		const { months } = await json<ReaderUsageResponse>(
			await r.admin.get("/api/admin/reader/usage"),
		);
		expect(months).toHaveLength(1);
		expect(months[0]?.requests).toBe(1);
		expect(months[0]?.month).toMatch(/^\d{4}-\d{2}$/);
		const used = (months[0]?.inputTokens ?? 0) + (months[0]?.outputTokens ?? 0);
		expect(used).toBeGreaterThan(0);

		await put(r.admin, "/api/admin/reader", {
			kind: "scripted",
			monthlyTokenLimit: used,
		});
		const calls = scriptedLog.length;
		const refused = await ask();
		expect(refused.status).toBe(429);
		expect(
			((await refused.json()) as { error: { code: string; message: string } })
				.error,
		).toEqual({
			code: "reader_limit",
			message: "This instance has reached its limit for the month.",
		});
		expect(scriptedLog.length).toBe(calls);

		// Usage from last month does not count.
		await r.env.handle.db
			.update(readerUsage)
			.set({ createdAt: new Date(Date.now() - 40 * 24 * 3600 * 1000) })
			.where(eq(readerUsage.feature, "ask"));
		expect((await events(await ask())).at(-1)?.type).toBe("done");

		// The rest of Scene is unaffected.
		expect(
			(await r.editor.get(`/api/projects/${r.projectId}/boards`)).status,
		).toBe(200);
	});

	it("keeps the answer when usage cannot be written, and says so in the server log", async () => {
		r = await setupReader();
		await writeScript(r.env, r.projectId, [
			["sceneHeading", "INT. KITCHEN - NIGHT"],
			["dialogue", "You sold the key. PLANTED-PROBLEM"],
		]);
		const logged = vi.spyOn(console, "error").mockImplementation(() => {});
		await r.env.handle.db.execute(
			sql`alter table reader_usage rename to reader_usage_gone`,
		);

		const answer = await events(
			await r.editor.post(`/api/projects/${r.projectId}/reader/ask`, {
				messages: [{ role: "user", content: "Where is the key?" }],
			}),
		);
		expect(answer.at(-1)?.type).toBe("done");
		expect(answer.some((event) => event.type === "error")).toBe(false);

		const notes = await r.editor.post(
			`/api/projects/${r.projectId}/reader/notes`,
			{ scope: "script" },
		);
		expect(notes.status).toBe(200);
		expect(((await notes.json()) as { created: number }).created).toBe(1);

		const lines = logged.mock.calls.map((call) => call.join(" "));
		const lost = lines.filter((line) =>
			line.startsWith("Reader usage was not recorded"),
		);
		expect(lost).toHaveLength(2);
		expect(lost[0]).toContain(`project ${r.projectId}`);
		expect(lost[0]).toContain(`user ${r.editor.id}`);
		expect(lost[0]).toMatch(
			/ask with scripted, \d+ input and \d+ output tokens/,
		);
		expect(lost[1]).toMatch(/notes with scripted/);
		expect(lines.some((line) => line.startsWith("Reader request failed"))).toBe(
			false,
		);
	});
});
