import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createScene } from "./app";
import { loadConfig } from "./config";
import { createDb } from "./db/client";
import { listen, serveWebClient } from "./server";

const config = await loadConfig();
const handle = await createDb({
	databaseUrl: config.databaseUrl,
	dataDir: join(config.dataDir, "pg"),
});
const scene = createScene({ db: handle.db, config });

const webDist = fileURLToPath(new URL("../../web/dist", import.meta.url));
if (existsSync(webDist)) serveWebClient(scene.app, webDist);

const server = await listen(scene, config.port);
console.log(`Scene is listening on port ${config.port} (${config.publicUrl})`);

let stopping = false;
async function stop() {
	if (stopping) return;
	stopping = true;
	await scene.realtime.hocuspocus.destroy();
	server.closeAllConnections();
	await new Promise((resolve) => server.close(resolve));
	await handle.close();
	process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
