import type { InstanceInfo, MeResponse } from "@scene/shared";
import { Hono } from "hono";
import type { AppDeps } from "../app";
import { type AppEnv, requireUser } from "../auth/session";
import { user } from "../db/schema";
import { getSettings } from "../settings";

export function instanceRoutes({ db, auth }: AppDeps) {
	const routes = new Hono<AppEnv>();

	routes.get("/instance", async (c) => {
		const settings = await getSettings(db);
		const [anyUser] = await db.select({ id: user.id }).from(user).limit(1);
		const body: InstanceInfo = { ...settings, hasUsers: Boolean(anyUser) };
		return c.json(body);
	});

	routes.get("/me", requireUser(auth), (c) => {
		const body: MeResponse = { user: c.get("user") };
		return c.json(body);
	});

	return routes;
}
