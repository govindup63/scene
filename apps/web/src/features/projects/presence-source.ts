import type { HocuspocusProvider } from "@hocuspocus/provider";
import { useEffect, useSyncExternalStore } from "react";

// The document the writer is looking at (the script on the Page, the board on the Desk). The bar
// shows who else is in it.
let source: HocuspocusProvider | null = null;
const listeners = new Set<() => void>();

function set(next: HocuspocusProvider | null) {
	source = next;
	for (const listener of listeners) listener();
}

export function usePresenceSource(provider: HocuspocusProvider | null) {
	useEffect(() => {
		set(provider);
		return () => {
			if (source === provider) set(null);
		};
	}, [provider]);
}

export function usePresenceProvider(): HocuspocusProvider | null {
	return useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		() => source,
	);
}
