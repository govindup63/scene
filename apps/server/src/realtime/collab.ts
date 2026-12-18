import { type Connection, Hocuspocus } from "@hocuspocus/server";
import type { Role, StatelessMessage } from "@scene/shared";
import * as Y from "yjs";
import type { Auth } from "../auth/auth";
import { roleIn } from "../auth/require-role";
import { getSessionUser } from "../auth/session";
import type { Db } from "../db/client";
import {
	deleteDocState,
	loadDocState,
	projectOfDoc,
	storeDocState,
} from "./persistence";

export interface ConnectionContext {
	userId: string;
	projectId: string;
	role: Role;
}

// Closing the whole socket, not only the document, makes the provider reconnect. Documents the
// user may still open authenticate again; the others fail authentication, which tells the client.
function drop(connection: Connection<ConnectionContext>): void {
	connection.close();
	connection.webSocket.close(4205, "Access changed");
}

class Refused extends Error {
	constructor(readonly reason: string) {
		super(reason);
	}
}

export function createRealtime({ db, auth }: { db: Db; auth: Auth }) {
	const hocuspocus = new Hocuspocus<ConnectionContext>({
		name: "scene",
		quiet: true,
		debounce: 2000,
		maxDebounce: 10000,
		async onAuthenticate({
			documentName,
			requestHeaders,
			connectionConfig,
		}): Promise<ConnectionContext> {
			const projectId = await projectOfDoc(db, documentName);
			if (!projectId) throw new Refused("not-found");
			const user = await getSessionUser(auth, requestHeaders);
			if (!user) throw new Refused("unauthenticated");
			const role = await roleIn(db, projectId, user.id);
			if (!role) throw new Refused("not-found");
			connectionConfig.readOnly = role === "viewer";
			return { userId: user.id, projectId, role };
		},
		async onLoadDocument({ documentName, document }) {
			const state = await loadDocState(db, documentName);
			if (state) Y.applyUpdate(document, state);
		},
		async onStoreDocument({ documentName, document }) {
			await storeDocState(db, documentName, Y.encodeStateAsUpdate(document));
		},
	});

	function* connections(
		match: (context: ConnectionContext) => boolean,
	): Generator<Connection<ConnectionContext>> {
		for (const document of hocuspocus.documents.values()) {
			for (const connection of document.getConnections()) {
				if (match(connection.context)) yield connection;
			}
		}
	}

	return {
		hocuspocus,

		broadcast(projectId: string, message: StatelessMessage): void {
			const payload = JSON.stringify(message);
			for (const document of hocuspocus.documents.values()) {
				const inProject = document
					.getConnections()
					.some((connection) => connection.context.projectId === projectId);
				if (inProject) document.broadcastStateless(payload);
			}
		},

		// Called after a membership change. A removed member's connections are closed; a member whose
		// role changed keeps their connections with write access matching the new role.
		applyAccess(projectId: string, userId: string, role: Role | null): void {
			this.broadcast(projectId, { type: "access-changed", userId });
			for (const connection of connections(
				(context) =>
					context.projectId === projectId && context.userId === userId,
			)) {
				if (role === null) {
					drop(connection);
				} else {
					connection.context.role = role;
					connection.readOnly = role === "viewer";
				}
			}
		},

		disconnectUser(userId: string): void {
			for (const connection of connections(
				(context) => context.userId === userId,
			)) {
				drop(connection);
			}
		},

		closeProject(projectId: string): void {
			for (const connection of connections(
				(context) => context.projectId === projectId,
			)) {
				drop(connection);
			}
		},

		async deleteDocument(documentName: string): Promise<void> {
			hocuspocus.closeConnections(documentName);
			await deleteDocState(db, documentName);
		},

		// The current state of a document: from memory when it is open, so unsaved edits are included.
		async readDocument(documentName: string): Promise<Y.Doc> {
			const doc = new Y.Doc();
			const open = hocuspocus.documents.get(documentName);
			const state = open
				? Y.encodeStateAsUpdate(open)
				: await loadDocState(db, documentName);
			if (state) Y.applyUpdate(doc, state);
			return doc;
		},
	};
}

export type Realtime = ReturnType<typeof createRealtime>;
