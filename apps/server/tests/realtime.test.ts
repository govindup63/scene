import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import { afterEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createDb } from "../src/db/client";
import { ydocs } from "../src/db/schema";
import {
	type Client,
	connect,
	createProject,
	type Running,
	setup,
	startServer,
	type TestEnv,
	waitFor,
} from "./helpers";

const cleanups: Array<() => Promise<void> | void> = [];

afterEach(async () => {
	while (cleanups.length) await cleanups.pop()?.();
});

async function start(): Promise<{
	env: TestEnv;
	running: Running;
	asha: Client;
	projectId: string;
}> {
	const env = await setup();
	const running = await startServer(env);
	cleanups.push(
		() => env.close(),
		() => running.stop(),
	);
	const asha = await env.signUp("Asha");
	const projectId = await createProject(asha);
	return { env, running, asha, projectId };
}

function track(provider: HocuspocusProvider): HocuspocusProvider {
	cleanups.push(() => provider.destroy());
	return provider;
}

function failure(provider: HocuspocusProvider): Promise<string> {
	return new Promise((resolve) => {
		provider.on("authenticationFailed", ({ reason }: { reason: string }) =>
			resolve(reason),
		);
	});
}

describe("connecting", () => {
	it("syncs a member's document", async () => {
		const { running, asha, projectId } = await start();
		const doc = new Y.Doc();
		const provider = track(
			connect(running, `script.${projectId}`, asha.cookie, doc),
		);
		await waitFor(() => provider.isSynced);
		expect(provider.isAuthenticated).toBe(true);
	});

	it("refuses a connection with no session", async () => {
		const { running, projectId } = await start();
		const provider = track(connect(running, `script.${projectId}`, null));
		expect(await failure(provider)).toBe("unauthenticated");
	});

	it("refuses a non-member, an unknown project, and an unknown document kind", async () => {
		const { env, running, projectId } = await start();
		const stranger = await env.signUp("Stranger");
		for (const name of [
			`script.${projectId}`,
			"script.nope",
			"board.nope",
			`notes.${projectId}`,
		]) {
			const provider = track(connect(running, name, stranger.cookie));
			expect(await failure(provider), name).toBe("not-found");
		}
	});
});

describe("persistence", () => {
	it("keeps a document across a server restart", async () => {
		const dataDir = await mkdtemp(join(tmpdir(), "scene-restart-"));
		cleanups.push(() => rm(dataDir, { recursive: true, force: true }));
		const pgDir = join(dataDir, "pg");

		const firstHandle = await createDb({ databaseUrl: null, dataDir: pgDir });
		const first = await setup({ handle: firstHandle, dataDir });
		const firstServer = await startServer(first);
		const asha = await first.signUp("Asha");
		const projectId = await createProject(asha);
		const name = `script.${projectId}`;

		const doc = new Y.Doc();
		const provider = connect(firstServer, name, asha.cookie, doc);
		await waitFor(() => provider.isSynced);
		doc.getMap("titlePage").set("title", "Monsoon");
		await waitFor(() => provider.unsyncedChanges === 0);
		provider.destroy();
		await waitFor(async () => {
			const rows = await firstHandle.db.select().from(ydocs);
			return rows.some((row) => row.name === name);
		});
		await firstServer.stop();
		await first.close();
		await firstHandle.close();

		const secondHandle = await createDb({ databaseUrl: null, dataDir: pgDir });
		const second = await setup({ handle: secondHandle, dataDir });
		const secondServer = await startServer(second);
		cleanups.push(
			() => secondHandle.close(),
			() => second.close(),
			() => secondServer.stop(),
		);
		const reloaded = new Y.Doc();
		track(connect(secondServer, name, asha.cookie, reloaded));
		await waitFor(
			() => reloaded.getMap("titlePage").get("title") === "Monsoon",
		);
	});
});
