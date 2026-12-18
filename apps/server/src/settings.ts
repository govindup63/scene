import type { AdminSettings, UpdateSettingsRequest } from "@scene/shared";
import { eq } from "drizzle-orm";
import type { Db } from "./db/client";
import { instanceSettings } from "./db/schema";

export async function getSettings(db: Db): Promise<AdminSettings> {
	await db.insert(instanceSettings).values({ id: 1 }).onConflictDoNothing();
	const [row] = await db
		.select()
		.from(instanceSettings)
		.where(eq(instanceSettings.id, 1));
	if (!row) throw new Error("instance settings row is missing");
	return {
		signupMode: row.signupMode === "invite_only" ? "invite_only" : "open",
		maxUploadBytes: row.maxUploadBytes,
	};
}

export async function updateSettings(
	db: Db,
	changes: UpdateSettingsRequest,
): Promise<AdminSettings> {
	await getSettings(db);
	if (Object.keys(changes).length > 0) {
		await db
			.update(instanceSettings)
			.set(changes)
			.where(eq(instanceSettings.id, 1));
	}
	return getSettings(db);
}
