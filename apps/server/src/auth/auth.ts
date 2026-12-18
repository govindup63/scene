import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin } from "better-auth/plugins";
import type { Config } from "../config";
import type { Db } from "../db/client";
import { account, session, user, verification } from "../db/schema";

// The server sets this header on every auth request from the connection it came in on, so
// rate limits count per client. Whatever a client sends under this name is replaced.
export const CLIENT_IP_HEADER = "x-scene-client-ip";

export function createAuth(db: Db, config: Config) {
	return betterAuth({
		appName: "Scene",
		baseURL: config.publicUrl,
		basePath: "/api/auth",
		secret: config.authSecret,
		database: drizzleAdapter(db, {
			provider: "pg",
			schema: { user, session, account, verification },
		}),
		emailAndPassword: { enabled: true },
		plugins: [admin()],
		telemetry: { enabled: false },
		advanced: { ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] } },
		databaseHooks: {
			user: {
				create: {
					before: async (data) => {
						const [existing] = await db
							.select({ id: user.id })
							.from(user)
							.limit(1);
						return { data: { ...data, role: existing ? "user" : "admin" } };
					},
				},
			},
		},
	});
}

export type Auth = ReturnType<typeof createAuth>;
