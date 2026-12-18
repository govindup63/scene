import type { HocuspocusProvider } from "@hocuspocus/provider";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
	addMember,
	type Client,
	connect,
	createProject,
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
let name: string;
const providers: HocuspocusProvider[] = [];

beforeEach(async () => {
	env = await setup();
	running = await startServer(env);
	asha = await env.signUp("Asha");
	ravi = await env.signUp("Ravi");
	const projectId = await createProject(asha);
	await addMember(asha, projectId, ravi, "editor");
	name = `script.${projectId}`;
});

afterEach(async () => {
	for (const provider of providers.splice(0)) provider.destroy();
	await running.stop();
	await env.close();
});

async function open(client: Client) {
	const doc = new Y.Doc();
	const provider = connect(running, name, client.cookie, doc);
	providers.push(provider);
	await waitFor(() => provider.isSynced);
	return { doc, provider, text: doc.getText("probe") };
}

describe("writing together", () => {
	it("converges when two editors type at once", async () => {
		const a = await open(asha);
		const b = await open(ravi);
		for (let i = 0; i < 20; i++) {
			a.text.insert(a.text.length, "a");
			b.text.insert(0, "b");
		}
		await waitFor(
			() => a.text.toString() === b.text.toString() && a.text.length === 40,
		);
		expect(a.text.toString().replaceAll("b", "")).toBe("a".repeat(20));
	});

	it("merges edits made while one editor was offline", async () => {
		const a = await open(asha);
		const b = await open(ravi);
		a.text.insert(0, "shared ");
		await waitFor(() => b.text.toString() === "shared ");

		const socket = b.provider.configuration.websocketProvider;
		socket.disconnect();
		await waitFor(() => socket.status === "disconnected");

		a.text.insert(a.text.length, "online");
		b.text.insert(0, "offline ");
		await new Promise((resolve) => setTimeout(resolve, 200));
		expect(b.text.toString()).toBe("offline shared ");

		await socket.connect();
		await waitFor(
			() =>
				a.text.toString() === b.text.toString() &&
				a.text.toString().includes("offline") &&
				a.text.toString().includes("online"),
		);
		expect(a.text.toString()).toBe("offline shared online");
	});
});
