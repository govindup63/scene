import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

export interface Config {
	port: number;
	dataDir: string;
	databaseUrl: string | null;
	publicUrl: string;
	authSecret: string;
	// Read the client's address from X-Forwarded-For. Only safe behind a proxy that sets it.
	trustProxy: boolean;
	// Allows the Reader's scripted stand-in model, for automated tests only.
	readerScripted: boolean;
}

type Env = Record<string, string | undefined>;

function nonEmpty(value: string | undefined): string | undefined {
	return value?.trim() ? value.trim() : undefined;
}

async function loadOrCreateSecret(dataDir: string): Promise<string> {
	const path = join(dataDir, "auth-secret");
	try {
		const stored = (await readFile(path, "utf8")).trim();
		if (stored) return stored;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
	}
	const secret = randomBytes(32).toString("base64url");
	await mkdir(dataDir, { recursive: true });
	await writeFile(path, `${secret}\n`, { mode: 0o600 });
	return secret;
}

export async function loadConfig(env: Env = process.env): Promise<Config> {
	const portText = nonEmpty(env.PORT) ?? "3000";
	const port = Number(portText);
	if (!Number.isInteger(port) || port < 0 || port > 65535) {
		throw new Error(`PORT must be a port number, got "${portText}"`);
	}
	const dataDir = resolve(nonEmpty(env.DATA_DIR) ?? "./data");
	const publicUrl = (
		nonEmpty(env.PUBLIC_URL) ?? `http://localhost:${port}`
	).replace(/\/+$/, "");
	const trustProxyText = nonEmpty(env.TRUST_PROXY) ?? "false";
	if (trustProxyText !== "true" && trustProxyText !== "false") {
		throw new Error(
			`TRUST_PROXY must be true or false, got "${trustProxyText}"`,
		);
	}
	const authSecret =
		nonEmpty(env.AUTH_SECRET) ?? (await loadOrCreateSecret(dataDir));
	return {
		port,
		dataDir,
		databaseUrl: nonEmpty(env.DATABASE_URL) ?? null,
		publicUrl,
		authSecret,
		trustProxy: trustProxyText === "true",
		readerScripted: nonEmpty(env.SCENE_READER_SCRIPTED) === "1",
	};
}
