import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.unmock("../src/lib/collab");

type Listener = (payload: unknown) => void;

class Emitter {
	listeners = new Map<string, Set<Listener>>();
	on(event: string, fn: Listener) {
		if (!this.listeners.has(event)) this.listeners.set(event, new Set());
		this.listeners.get(event)?.add(fn);
		return this;
	}
	off(event: string, fn: Listener) {
		this.listeners.get(event)?.delete(fn);
		return this;
	}
	emit(event: string, payload?: unknown) {
		for (const fn of this.listeners.get(event) ?? []) fn(payload);
	}
}

const fakes = vi.hoisted(() => ({
	sockets: [] as unknown[],
	providers: [] as unknown[],
	persistences: [] as unknown[],
}));

vi.mock("@hocuspocus/provider", () => {
	class HocuspocusProviderWebsocket extends Emitter {
		configuration: Record<string, unknown>;
		status = "disconnected";
		connect = vi.fn();
		disconnect = vi.fn();
		destroy = vi.fn();
		constructor(configuration: Record<string, unknown>) {
			super();
			this.configuration = configuration;
			fakes.sockets.push(this);
		}
	}
	class HocuspocusProvider extends Emitter {
		configuration: Record<string, unknown>;
		unsyncedChanges = 0;
		isSynced = false;
		awarenessFields: Record<string, unknown> = {};
		attach = vi.fn();
		detach = vi.fn();
		destroy = vi.fn();
		constructor(configuration: Record<string, unknown>) {
			super();
			this.configuration = configuration;
			fakes.providers.push(this);
		}
		get document() {
			return this.configuration.document;
		}
		setAwarenessField(key: string, value: unknown) {
			this.awarenessFields[key] = value;
		}
	}
	return {
		HocuspocusProvider,
		HocuspocusProviderWebsocket,
		WebSocketStatus: {
			Connecting: "connecting",
			Connected: "connected",
			Disconnected: "disconnected",
		},
	};
});

vi.mock("y-indexeddb", () => {
	class IndexeddbPersistence extends Emitter {
		name: string;
		destroy = vi.fn(async () => {});
		constructor(name: string) {
			super();
			this.name = name;
			fakes.persistences.push(this);
		}
	}
	return { IndexeddbPersistence };
});

const handleMessage = vi.fn();
vi.mock("../src/features/projects/ProjectContext", () => ({
	useProject: () => ({ userId: "u1", handleMessage }),
}));
vi.mock("../src/features/auth/session", () => ({
	useSession: () => ({
		status: "signed-in",
		me: { id: "u1", name: "Asha" },
	}),
}));

const { useCollabDoc, userColor } = await import("../src/lib/collab");

interface FakeSocket extends Emitter {
	configuration: Record<string, unknown>;
	status: string;
	connect: ReturnType<typeof vi.fn>;
	disconnect: ReturnType<typeof vi.fn>;
	destroy: ReturnType<typeof vi.fn>;
}
interface FakeProvider extends Emitter {
	configuration: Record<string, unknown>;
	unsyncedChanges: number;
	awarenessFields: Record<string, unknown>;
	attach: ReturnType<typeof vi.fn>;
	destroy: ReturnType<typeof vi.fn>;
}
interface FakePersistence extends Emitter {
	name: string;
	destroy: ReturnType<typeof vi.fn>;
}

const lastSocket = () => fakes.sockets.at(-1) as FakeSocket;
const lastProvider = () => fakes.providers.at(-1) as FakeProvider;
const lastPersistence = () => fakes.persistences.at(-1) as FakePersistence;

// Sessions are torn down on a timer after the last user leaves.
afterEach(() => new Promise((resolve) => setTimeout(resolve, 5)));

beforeEach(() => {
	fakes.sockets.length = 0;
	fakes.providers.length = 0;
	fakes.persistences.length = 0;
	handleMessage.mockReset();
});

describe("useCollabDoc", () => {
	it("connects to /collab with the cookie token and mirrors to IndexedDB under the doc name", () => {
		const { result, unmount } = renderHook(() => useCollabDoc("script.p1"));
		expect(lastSocket().configuration.url).toBe(
			`ws://${window.location.host}/collab`,
		);
		expect(lastProvider().configuration.name).toBe("script.p1");
		expect(lastProvider().configuration.token).toBe("cookie");
		expect(lastProvider().attach).toHaveBeenCalled();
		expect(lastSocket().connect).toHaveBeenCalled();
		expect(lastPersistence().name).toBe("script.p1");
		expect(result.current.status).toBe("connecting");
		expect(result.current.ready).toBe(false);
		expect(lastProvider().awarenessFields.user).toEqual({
			id: "u1",
			name: "Asha",
			color: userColor("u1"),
		});
		unmount();
	});

	it("maps connection and unsynced changes to saved, saving, and offline", () => {
		const { result, unmount } = renderHook(() => useCollabDoc("script.p1"));
		const provider = lastProvider();
		const socket = lastSocket();

		act(() => lastPersistence().emit("synced"));
		expect(result.current.ready).toBe(true);

		act(() => {
			socket.emit("status", { status: "connected" });
			provider.emit("synced", { state: true });
		});
		expect(result.current.status).toBe("saved");

		act(() => {
			provider.unsyncedChanges = 2;
			provider.emit("unsyncedChanges", { number: 2 });
		});
		expect(result.current.status).toBe("saving");

		act(() => {
			provider.unsyncedChanges = 0;
			provider.emit("unsyncedChanges", { number: 0 });
		});
		expect(result.current.status).toBe("saved");

		act(() => socket.emit("status", { status: "disconnected" }));
		expect(result.current.status).toBe("offline");

		act(() => socket.emit("status", { status: "connecting" }));
		expect(result.current.status).toBe("offline");

		act(() => {
			socket.emit("status", { status: "connected" });
			provider.emit("synced", { state: true });
		});
		expect(result.current.status).toBe("saved");
		unmount();
	});

	it("stops syncing and reports the reason when authentication fails", () => {
		const { result, unmount } = renderHook(() => useCollabDoc("script.p1"));
		act(() => {
			lastSocket().emit("status", { status: "connected" });
			lastProvider().emit("authenticationFailed", {
				reason: "You are no longer a member of this project.",
			});
		});
		expect(result.current.status).toBe("denied");
		expect(result.current.deniedReason).toBe(
			"You are no longer a member of this project.",
		);
		expect(lastSocket().disconnect).toHaveBeenCalled();

		act(() => lastSocket().emit("status", { status: "disconnected" }));
		expect(result.current.status).toBe("denied");
		unmount();
	});

	it("passes valid stateless messages to the project and ignores others", () => {
		const { unmount } = renderHook(() => useCollabDoc("script.p1"));
		act(() => {
			lastProvider().emit("stateless", {
				payload: JSON.stringify({ type: "boards-changed" }),
			});
			lastProvider().emit("stateless", { payload: "not json" });
			lastProvider().emit("stateless", {
				payload: JSON.stringify({ type: "unknown" }),
			});
		});
		expect(handleMessage).toHaveBeenCalledTimes(1);
		expect(handleMessage).toHaveBeenCalledWith({ type: "boards-changed" });
		unmount();
	});

	it("shows offline as soon as the browser loses the network and reconnects when it returns", () => {
		const { result, unmount } = renderHook(() => useCollabDoc("script.p1"));
		const socket = lastSocket();
		const closes: unknown[] = [];
		socket.on("close", (payload) => closes.push(payload));
		act(() => {
			socket.status = "connected";
			socket.emit("status", { status: "connected" });
			lastProvider().emit("synced", { state: true });
		});
		expect(result.current.status).toBe("saved");

		act(() => {
			window.dispatchEvent(new Event("offline"));
		});
		expect(result.current.status).toBe("offline");
		expect(closes).toHaveLength(1);

		socket.connect.mockClear();
		act(() => {
			window.dispatchEvent(new Event("online"));
		});
		expect(socket.connect).toHaveBeenCalled();
		unmount();
	});

	it("handles a message once when several documents of the project are open", () => {
		const page = renderHook(() => useCollabDoc("script.p1"));
		const marginReader = renderHook(() => useCollabDoc("board.b1"));
		const pageAgain = renderHook(() => useCollabDoc("script.p1"));
		const [script, board] = fakes.providers as FakeProvider[];
		const [scriptSocket, boardSocket] = fakes.sockets as FakeSocket[];
		act(() => {
			scriptSocket?.emit("status", { status: "connected" });
			script?.emit("synced", { state: true });
			boardSocket?.emit("status", { status: "connected" });
			board?.emit("synced", { state: true });
		});
		const payload = JSON.stringify({ type: "project-deleted" });
		act(() => {
			script?.emit("stateless", { payload });
			board?.emit("stateless", { payload });
		});
		expect(handleMessage).toHaveBeenCalledTimes(1);

		// With the script closed, the board still delivers messages.
		page.unmount();
		pageAgain.unmount();
		act(() => board?.emit("stateless", { payload }));
		expect(handleMessage).toHaveBeenCalledTimes(2);
		marginReader.unmount();
	});

	it("does not announce presence for a document read in the background", async () => {
		const reader = renderHook(() =>
			useCollabDoc("board.b1", { presence: false }),
		);
		const provider = lastProvider();
		expect(provider.awarenessFields.user).toBeUndefined();

		const view = renderHook(() => useCollabDoc("board.b1"));
		expect(provider.awarenessFields.user).toEqual({
			id: "u1",
			name: "Asha",
			color: userColor("u1"),
		});

		view.unmount();
		await new Promise((resolve) => setTimeout(resolve, 5));
		expect(provider.awarenessFields.user).toBeNull();
		reader.unmount();
	});

	it("destroys the provider, socket, and persistence on unmount", async () => {
		const { unmount } = renderHook(() => useCollabDoc("script.p1"));
		const provider = lastProvider();
		const socket = lastSocket();
		const persistence = lastPersistence();
		unmount();
		await new Promise((resolve) => setTimeout(resolve, 10));
		expect(provider.destroy).toHaveBeenCalled();
		expect(socket.destroy).toHaveBeenCalled();
		expect(persistence.destroy).toHaveBeenCalled();
	});
});

describe("userColor", () => {
	it("returns a stable six-digit hex colour per user", () => {
		expect(userColor("u1")).toMatch(/^#[0-9a-f]{6}$/);
		expect(userColor("u1")).toBe(userColor("u1"));
		expect(userColor("u1")).not.toBe(userColor("someone-else"));
	});
});
