import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadConfig } from "../src/config";

let dir: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "scene-config-"));
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

describe("loadConfig", () => {
	it("uses defaults when nothing is set", async () => {
		const config = await loadConfig({ DATA_DIR: dir });
		expect(config.port).toBe(3000);
		expect(config.databaseUrl).toBeNull();
		expect(config.publicUrl).toBe("http://localhost:3000");
		expect(config.dataDir).toBe(dir);
		expect(config.trustProxy).toBe(false);
	});

	it("trusts a reverse proxy only when TRUST_PROXY is true", async () => {
		expect(
			(await loadConfig({ DATA_DIR: dir, TRUST_PROXY: "true" })).trustProxy,
		).toBe(true);
		expect(
			(await loadConfig({ DATA_DIR: dir, TRUST_PROXY: "false" })).trustProxy,
		).toBe(false);
		await expect(
			loadConfig({ DATA_DIR: dir, TRUST_PROXY: "yes" }),
		).rejects.toThrow(/TRUST_PROXY/);
	});

	it("reads values from the environment", async () => {
		const config = await loadConfig({
			DATA_DIR: dir,
			PORT: "4100",
			DATABASE_URL: "postgres://u:p@db:5432/scene",
			PUBLIC_URL: "https://scene.example.org/",
			AUTH_SECRET: "x".repeat(40),
		});
		expect(config.port).toBe(4100);
		expect(config.databaseUrl).toBe("postgres://u:p@db:5432/scene");
		expect(config.publicUrl).toBe("https://scene.example.org");
		expect(config.authSecret).toBe("x".repeat(40));
	});

	it("generates a secret on first start and reuses it", async () => {
		const first = await loadConfig({ DATA_DIR: dir });
		expect(first.authSecret.length).toBeGreaterThanOrEqual(32);
		const stored = await readFile(join(dir, "auth-secret"), "utf8");
		expect(stored.trim()).toBe(first.authSecret);
		const second = await loadConfig({ DATA_DIR: dir });
		expect(second.authSecret).toBe(first.authSecret);
	});

	it("refuses a port that is not a number", async () => {
		await expect(loadConfig({ DATA_DIR: dir, PORT: "abc" })).rejects.toThrow(
			/PORT/,
		);
	});
});
