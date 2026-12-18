import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import { migrate as migratePostgres } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as schema from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface DbHandle {
	db: Db;
	close: () => Promise<void>;
}

const migrationsFolder = fileURLToPath(
	new URL("../../drizzle", import.meta.url),
);

// With a DATABASE_URL, connect to Postgres. Without one, run PGlite in process: on disk when a
// data directory is given, in memory otherwise.
export async function createDb(options: {
	databaseUrl: string | null;
	dataDir: string | null;
}): Promise<DbHandle> {
	if (options.databaseUrl) {
		const client = postgres(options.databaseUrl, { onnotice: () => {} });
		const db = drizzlePostgres({ client, schema });
		await migratePostgres(db, { migrationsFolder });
		return { db, close: () => client.end() };
	}
	if (options.dataDir) await mkdir(options.dataDir, { recursive: true });
	const client = options.dataDir ? new PGlite(options.dataDir) : new PGlite();
	const db = drizzlePglite({ client, schema });
	await migratePglite(db, { migrationsFolder });
	return { db, close: () => client.close() };
}
