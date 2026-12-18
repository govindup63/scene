import {
	HocuspocusProvider,
	HocuspocusProviderWebsocket,
	WebSocketStatus,
} from "@hocuspocus/provider";
import { parseStatelessMessage, type StatelessMessage } from "@scene/shared";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { IndexeddbPersistence } from "y-indexeddb";
import * as Y from "yjs";
import { useSession } from "../features/auth/session";
import { useProject } from "../features/projects/ProjectContext";

export type SyncStatus =
	"connecting" | "saved" | "saving" | "offline" | "denied";

export interface CollabDoc {
	doc: Y.Doc;
	provider: HocuspocusProvider;
	status: SyncStatus;
	ready: boolean;
	deniedReason: string | null;
}

interface Snapshot {
	status: SyncStatus;
	ready: boolean;
	deniedReason: string | null;
}

// One live session per open document name, shared by every component that opens it.
interface Session {
	name: string;
	doc: Y.Doc;
	socket: SceneSocket;
	provider: HocuspocusProvider;
	persistence: IndexeddbPersistence | null;
	users: number;
	connected: boolean;
	synced: boolean;
	wentOffline: boolean;
	snapshot: Snapshot;
	listeners: Set<() => void>;
	// Components that want the project's stateless messages from this document.
	handlers: Set<{ current: (message: StatelessMessage) => void }>;
	// Components showing this document to the writer, as opposed to reading it in the background.
	present: number;
}

// Dropping a connection the way the provider does itself when it stops hearing from the server,
// so the socket and every document on it treat it as closed.
class SceneSocket extends HocuspocusProviderWebsocket {
	drop() {
		this.emit("close", { event: { code: 4408, reason: "offline" } });
	}
}

const sessions = new Map<string, Session>();

// The server sends each project message on every open document of the project, so a tab with
// the Page and a board open receives it twice. Only one document, preferably a synced one,
// passes messages on.
function messageSource(): Session | null {
	let first: Session | null = null;
	for (const session of sessions.values()) {
		if (session.handlers.size === 0) continue;
		if (session.synced) return session;
		first ??= session;
	}
	return first;
}

function collabUrl(): string {
	const protocol = window.location.protocol === "https:" ? "wss" : "ws";
	return `${protocol}://${window.location.host}/collab`;
}

function update(session: Session, patch: Partial<Snapshot>) {
	session.snapshot = { ...session.snapshot, ...patch };
	for (const listener of session.listeners) listener();
}

function refreshStatus(session: Session) {
	if (session.snapshot.status === "denied") return;
	let status: SyncStatus;
	if (!session.connected) {
		status = session.wentOffline ? "offline" : "connecting";
	} else if (!session.synced) {
		status = "connecting";
	} else {
		status = session.provider.unsyncedChanges > 0 ? "saving" : "saved";
	}
	if (status !== session.snapshot.status) update(session, { status });
}

function createSession(name: string): Session {
	const doc = new Y.Doc();
	const socket = new SceneSocket({
		url: collabUrl(),
		autoConnect: false,
	});
	const provider = new HocuspocusProvider({
		websocketProvider: socket,
		name,
		document: doc,
		token: "cookie",
	});
	const session: Session = {
		name,
		doc,
		socket,
		provider,
		persistence: null,
		users: 0,
		connected: false,
		synced: false,
		wentOffline: false,
		snapshot: { status: "connecting", ready: false, deniedReason: null },
		listeners: new Set(),
		handlers: new Set(),
		present: 0,
	};

	socket.on("status", ({ status }: { status: WebSocketStatus }) => {
		session.connected = status === WebSocketStatus.Connected;
		if (status === WebSocketStatus.Disconnected) {
			session.synced = false;
			// After the first drop, reconnect attempts still read as offline.
			session.wentOffline = true;
		}
		refreshStatus(session);
	});
	provider.on("synced", ({ state }: { state: boolean }) => {
		session.synced = state;
		if (state) {
			if (!session.snapshot.ready) update(session, { ready: true });
		}
		refreshStatus(session);
	});
	provider.on("unsyncedChanges", () => refreshStatus(session));
	provider.on("stateless", ({ payload }: { payload: string }) => {
		if (messageSource() !== session) return;
		const message = parseStatelessMessage(payload);
		const [handler] = session.handlers;
		if (message && handler) handler.current(message);
	});
	provider.on("authenticationFailed", ({ reason }: { reason: string }) => {
		socket.disconnect();
		update(session, {
			status: "denied",
			deniedReason: reason || "You no longer have access to this project.",
		});
	});
	return session;
}

// The provider only notices a dead connection after 30 seconds without a message. When the
// browser knows the network is gone, the writer is told at once, and the connection is tried
// again as soon as the network is back instead of after the provider's back-off.
function onNetworkChange(online: boolean) {
	for (const session of sessions.values()) {
		if (session.snapshot.status === "denied") continue;
		if (online) {
			void session.socket.connect();
			continue;
		}
		if (session.socket.status === WebSocketStatus.Connected)
			session.socket.drop();
		session.connected = false;
		session.synced = false;
		session.wentOffline = true;
		refreshStatus(session);
	}
}

if (typeof window !== "undefined") {
	window.addEventListener("offline", () => onNetworkChange(false));
	window.addEventListener("online", () => onNetworkChange(true));
}

function start(session: Session) {
	session.persistence = new IndexeddbPersistence(session.name, session.doc);
	session.persistence.on("synced", () => {
		if (!session.snapshot.ready) update(session, { ready: true });
	});
	session.provider.attach();
	session.socket.connect();
}

function stop(session: Session) {
	sessions.delete(session.name);
	session.provider.destroy();
	session.socket.destroy();
	void session.persistence?.destroy();
	session.doc.destroy();
}

function acquire(name: string): Session {
	let session = sessions.get(name);
	if (!session) {
		session = createSession(name);
		sessions.set(name, session);
	}
	return session;
}

// djb2 hash of the id picks a hue; saturation and lightness stay fixed so names stay readable.
export function userColor(userId: string): string {
	let hash = 5381;
	for (let i = 0; i < userId.length; i++) {
		hash = ((hash << 5) + hash + userId.charCodeAt(i)) | 0;
	}
	const hue = Math.abs(hash) % 360;
	const s = 0.65;
	const l = 0.42;
	const f = (n: number) => {
		const k = (n + hue / 30) % 12;
		const value =
			l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
		return Math.round(value * 255)
			.toString(16)
			.padStart(2, "0");
	};
	return `#${f(0)}${f(8)}${f(4)}`;
}

// `presence: false` opens the document without showing the writer to others in it, for
// documents read in the background.
export function useCollabDoc(
	docName: string,
	{ presence = true }: { presence?: boolean } = {},
): CollabDoc {
	const { userId, handleMessage } = useProject();
	const sessionState = useSession();
	const userName =
		sessionState.status === "signed-in" ? sessionState.me.name : "";
	const [session, setSession] = useState(() => acquire(docName));
	const current = session.name === docName ? session : acquire(docName);
	if (current !== session) setSession(current);

	const handleRef = useRef(handleMessage);
	handleRef.current = handleMessage;

	useEffect(() => {
		let active = current;
		// A strict-mode remount can find the session already torn down.
		if (!sessions.has(active.name)) {
			active = acquire(active.name);
			setSession(active);
		}
		active.users += 1;
		if (active.users === 1 && !active.persistence) start(active);
		const handler = handleRef;
		active.handlers.add(handler);
		return () => {
			active.handlers.delete(handler);
			active.users -= 1;
			// Deferred so an immediate remount of the same document keeps the session.
			setTimeout(() => {
				if (active.users === 0 && sessions.get(active.name) === active)
					stop(active);
			}, 0);
		};
	}, [current]);

	useEffect(() => {
		if (!presence) return;
		current.present += 1;
		current.provider.setAwarenessField("user", {
			id: userId,
			name: userName,
			color: userColor(userId),
		});
		return () => {
			current.present -= 1;
			if (current.present === 0)
				current.provider.setAwarenessField("user", null);
		};
	}, [current, userId, userName, presence]);

	const snapshot = useSyncExternalStore(
		(listener) => {
			current.listeners.add(listener);
			return () => current.listeners.delete(listener);
		},
		() => current.snapshot,
	);

	return {
		doc: current.doc,
		provider: current.provider,
		...snapshot,
	};
}
