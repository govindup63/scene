import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { serveWebClient } from "../src/server";
import { setup, type TestEnv } from "./helpers";

const INDEX = "<!doctype html><title>Scene</title>";

let env: TestEnv;
let dist: string;

beforeAll(async () => {
	dist = await mkdtemp(join(tmpdir(), "scene-dist-"));
	await mkdir(join(dist, "assets"));
	await writeFile(join(dist, "index.html"), INDEX);
	await writeFile(join(dist, "assets", "index-abc123.js"), "console.log(1)");
	await writeFile(join(dist, "favicon.svg"), "<svg/>");
	env = await setup();
	serveWebClient(env.scene.app, dist);
});

afterAll(async () => {
	await env.close();
	await rm(dist, { recursive: true, force: true });
});

describe("serveWebClient", () => {
	it("serves index.html at the root without caching it", async () => {
		const response = await env.request("/");
		expect(response.status).toBe(200);
		expect(await response.text()).toBe(INDEX);
		expect(response.headers.get("cache-control")).toBe("no-cache");
	});

	it("falls back to index.html for client routes", async () => {
		const response = await env.request("/p/abc/script");
		expect(response.status).toBe(200);
		expect(response.headers.get("content-type")).toMatch(/text\/html/);
		expect(await response.text()).toBe(INDEX);
		expect(response.headers.get("cache-control")).toBe("no-cache");
	});

	it("caches hashed assets for a year", async () => {
		const response = await env.request("/assets/index-abc123.js");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe(
			"public, max-age=31536000, immutable",
		);
	});

	it("does not cache unhashed files at the root", async () => {
		const response = await env.request("/favicon.svg");
		expect(response.status).toBe(200);
		expect(response.headers.get("cache-control")).toBe("no-cache");
	});

	it("answers a plain request for /collab with an API error, not the client", async () => {
		const response = await env.request("/collab");
		expect(response.status).toBe(426);
		expect(response.headers.get("content-type")).toMatch(/application\/json/);
		expect(await response.json()).toMatchObject({
			error: { code: "invalid_request" },
		});
	});

	it("leaves the API alone", async () => {
		const instance = await env.request("/api/instance");
		expect(instance.headers.get("content-type")).toMatch(/application\/json/);
		const missing = await env.request("/api/no-such-route");
		expect(missing.status).toBe(404);
		expect(missing.headers.get("content-type")).toMatch(/application\/json/);
	});
});
