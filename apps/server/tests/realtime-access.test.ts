import type { HocuspocusProvider } from "@hocuspocus/provider";
import type { BoardsResponse, StatelessMessage } from "@scene/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
	addMember,
	type Client,
	connect,
	createProject,
	json,
	type Running,
	setup,
	startServer,
	type TestEnv,
	waitFor,
} from "./helpers";

let env: TestEnv;
let running: Running;
let asha: Client;
let ravi: Client;
let projectId: string;
const providers: HocuspocusProvider[] = [];

beforeEach(async () => {
	env = await setup();
	running = await startServer(env);
	asha = await env.signUp("Asha");
	ravi = await env.signUp("Ravi");
	projectId = await createProject(asha);
});

afterEach(async () => {
	for (const provider of providers.splice(0)) provider.destroy();
	await running.stop();
	await env.close();
});

async function open(client: Client, name = `script.${projectId}`) {
	const doc = new Y.Doc();
	const messages: StatelessMessage[] = [];
	const provider = connect(running, name, client.cookie, doc);
	provider.on("stateless", ({ payload }: { payload: string }) => {
		messages.push(JSON.parse(payload) as StatelessMessage);
	});
	providers.push(provider);
	await waitFor(() => provider.isSynced);
	return { doc, provider, messages };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("roles on live connections", () => {
	it("drops updates from a viewer", async () => {
		await addMember(asha, projectId, ravi, "viewer");
		const owner = await open(asha);
		const viewer = await open(ravi);

		viewer.doc.getMap("titlePage").set("title", "from viewer");
		owner.doc.getMap("titlePage").set("credit", "from owner");
		await waitFor(
			() => viewer.doc.getMap("titlePage").get("credit") === "from owner",
		);
		await sleep(300);
		expect(owner.doc.getMap("titlePage").get("title")).toBeUndefined();
		const server = await env.scene.realtime.readDocument(`script.${projectId}`);
		expect(server.getMap("titlePage").get("title")).toBeUndefined();
	});

	it("closes a removed member's connection and refuses them on reconnect", async () => {
		await addMember(asha, projectId, ravi, "editor");
		const member = await open(ravi);
		let failed = "";
		member.provider.on(
			"authenticationFailed",
			({ reason }: { reason: string }) => {
				failed = reason;
			},
		);

		await asha.del(`/api/projects/${projectId}/members/${ravi.id}`);
		await waitFor(() =>
			member.messages.some(
				(m) => m.type === "access-changed" && m.userId === ravi.id,
			),
		);
		await waitFor(() => failed === "not-found", 8000);
	});

	it("turns an editor's connection read-only when demoted", async () => {
		await addMember(asha, projectId, ravi, "editor");
		const owner = await open(asha);
		const member = await open(ravi);
		member.doc.getMap("titlePage").set("title", "before");
		await waitFor(
			() => owner.doc.getMap("titlePage").get("title") === "before",
		);

		await asha.patch(`/api/projects/${projectId}/members/${ravi.id}`, {
			role: "viewer",
		});
		await waitFor(() =>
			member.messages.some((m) => m.type === "access-changed"),
		);
		member.doc.getMap("titlePage").set("title", "after");
		await sleep(300);
		expect(owner.doc.getMap("titlePage").get("title")).toBe("before");
	});

	it("disconnects a disabled account", async () => {
		await addMember(asha, projectId, ravi, "editor");
		const member = await open(ravi);
		let failed = "";
		member.provider.on(
			"authenticationFailed",
			({ reason }: { reason: string }) => {
				failed = reason;
			},
		);
		await asha.patch(`/api/admin/users/${ravi.id}`, { disabled: true });
		await waitFor(() => failed === "unauthenticated", 8000);
	});
});

describe("stateless messages", () => {
	it("tells every open document of the project what changed", async () => {
		await addMember(asha, projectId, ravi, "editor");
		const { boards } = await json<BoardsResponse>(
			await asha.get(`/api/projects/${projectId}/boards`),
		);
		const script = await open(ravi);
		const board = await open(ravi, `board.${boards[0]?.id}`);
		const otherProject = await createProject(asha, "Other");
		const elsewhere = await open(asha, `script.${otherProject}`);

		await asha.post(`/api/projects/${projectId}/boards`, { name: "Mood" });
		await asha.post(`/api/projects/${projectId}/characters`, {
			name: "Arjun",
			boardId: null,
		});
		await asha.post(`/api/projects/${projectId}/invitations`, {
			role: "viewer",
		});

		for (const { messages } of [script, board]) {
			await waitFor(() =>
				["boards-changed", "characters-changed", "members-changed"].every(
					(type) => messages.some((m) => m.type === type),
				),
			);
		}

		await asha.del(`/api/projects/${projectId}`, { confirmName: "Film" });
		await waitFor(() =>
			script.messages.some((m) => m.type === "project-deleted"),
		);
		expect(elsewhere.messages).toEqual([]);
	});
});
