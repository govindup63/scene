import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createDb } from "../src/db/client";
import * as schema from "../src/db/schema";
import { projects, user } from "../src/db/schema";

describe("createDb", () => {
	it("creates every table in an in-memory database", async () => {
		const { db, close } = await createDb({ databaseUrl: null, dataDir: null });
		for (const table of Object.values(schema)) {
			await expect(db.select().from(table).limit(1)).resolves.toEqual([]);
		}
		await close();
	});

	it("keeps data on disk across restarts", async () => {
		const dir = await mkdtemp(join(tmpdir(), "scene-db-"));
		try {
			const first = await createDb({ databaseUrl: null, dataDir: dir });
			await first.db.insert(user).values({
				id: "u1",
				name: "Asha",
				email: "asha@example.org",
			});
			await first.db
				.insert(projects)
				.values({ id: "p1", name: "Film", format: "film", createdBy: "u1" });
			await first.close();

			const second = await createDb({ databaseUrl: null, dataDir: dir });
			const rows = await second.db.select().from(projects);
			expect(rows.map((row) => row.name)).toEqual(["Film"]);
			await second.close();
		} finally {
			await rm(dir, { recursive: true, force: true });
		}
	});
});
