import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

// The suite runs its own Scene: the built client served by the server on one port, with a fresh
// data folder each run. It never touches a dev server on 3000 or 5173.
const PORT = 4318;
const BASE_URL = `http://localhost:${PORT}`;

// Workers load this file too; they inherit what the main process made. Every account in a run
// uses this generated password (see e2e/helpers.ts).
process.env.SCENE_E2E_DATA_DIR ??= mkdtempSync(join(tmpdir(), "scene-e2e-"));
process.env.SCENE_E2E_PASSWORD ??= randomBytes(18).toString("base64url");
process.env.SCENE_E2E_URL = BASE_URL;

export default defineConfig({
	testDir: "e2e",
	globalSetup: "./e2e/global-setup.ts",
	// Tests share one instance and its admin settings, so they run one at a time.
	workers: 1,
	timeout: 60_000,
	expect: { timeout: 10_000 },
	use: { baseURL: BASE_URL, trace: "retain-on-failure" },
	projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
	webServer: {
		command: "bun run build && bun run --filter @scene/server start",
		url: `${BASE_URL}/api/instance`,
		reuseExistingServer: false,
		timeout: 180_000,
		env: {
			PORT: String(PORT),
			PUBLIC_URL: BASE_URL,
			DATA_DIR: process.env.SCENE_E2E_DATA_DIR,
			DATABASE_URL: "",
			AUTH_SECRET: "",
			// The Reader's scripted stand-in model (apps/server/src/reader/model/scripted.ts).
			SCENE_READER_SCRIPTED: "1",
		},
	},
});
