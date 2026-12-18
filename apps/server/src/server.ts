import { createServer, type IncomingMessage, type Server } from "node:http";
import { join, sep } from "node:path";
import type { WebSocketLike } from "@hocuspocus/server";
import { getRequestListener } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import type { Context, Hono } from "hono";
import { type RawData, WebSocketServer } from "ws";
import type { Scene } from "./app";
import type { AppEnv } from "./auth/session";

export const COLLAB_PATH = "/collab";

function toRequest(incoming: IncomingMessage): Request {
	const headers = new Headers();
	for (const [name, value] of Object.entries(incoming.headers)) {
		if (value === undefined) continue;
		headers.set(name, Array.isArray(value) ? value.join(", ") : value);
	}
	const host = incoming.headers.host ?? "localhost";
	return new Request(`http://${host}${incoming.url ?? "/"}`, { headers });
}

function toBytes(data: RawData): Uint8Array {
	if (Array.isArray(data)) return new Uint8Array(Buffer.concat(data));
	return data instanceof ArrayBuffer ? new Uint8Array(data) : data;
}

// One Node server for the HTTP API, the web client, and the real-time endpoint at /collab.
export function listen(scene: Scene, port: number): Promise<Server> {
	const server = createServer(getRequestListener(scene.app.fetch));
	const sockets = new WebSocketServer({ noServer: true });

	server.on("upgrade", (incoming, socket, head) => {
		const path = new URL(incoming.url ?? "/", "http://localhost").pathname;
		if (path !== COLLAB_PATH) {
			socket.destroy();
			return;
		}
		sockets.handleUpgrade(incoming, socket, head, (ws) => {
			const connection = scene.realtime.hocuspocus.handleConnection(
				ws as unknown as WebSocketLike,
				toRequest(incoming),
			);
			ws.on("message", (data) => connection.handleMessage(toBytes(data)));
			ws.on("pong", () => connection.touch());
			ws.on("close", (code, reason) =>
				connection.handleClose({ code, reason: reason.toString() }),
			);
			ws.on("error", (error) => console.error("collab socket error", error));
		});
	});

	return new Promise((resolve, reject) => {
		server.once("error", reject);
		server.listen(port, () => {
			server.off("error", reject);
			resolve(server);
		});
	});
}

// Serves the built web client, falling back to index.html so client-side routes load.
// Vite puts a content hash in every file name under assets/, so those can be cached for good.
// Everything else, index.html above all, is revalidated on each load so upgrades reach browsers.
export function serveWebClient(app: Hono<AppEnv>, root: string): void {
	const assets = join(root, "assets") + sep;
	const onFound = (path: string, c: Context) => {
		c.header(
			"Cache-Control",
			path.startsWith(assets)
				? "public, max-age=31536000, immutable"
				: "no-cache",
		);
	};
	app.get("*", serveStatic({ root, onFound }));
	app.get("*", serveStatic({ root, path: "index.html", onFound }));
}
