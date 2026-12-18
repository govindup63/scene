import type { HocuspocusProvider } from "@hocuspocus/provider";
import type { Editor } from "@tiptap/core";
import { useSyncExternalStore } from "react";
import type * as Y from "yjs";

// What the open Page shares with the project header and with features built on the script.
export interface PageState {
	editor: Editor | null;
	doc: Y.Doc | null;
	provider: HocuspocusProvider | null;
	// Normalised character names in the scene holding the cursor, in order of appearance.
	sceneCharacters: string[];
}

const EMPTY: PageState = {
	editor: null,
	doc: null,
	provider: null,
	sceneCharacters: [],
};

let state = EMPTY;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function setPageState(patch: Partial<PageState>) {
	state = { ...state, ...patch };
	for (const listener of listeners) listener();
}

export function clearPageState() {
	setPageState(EMPTY);
}

export function usePageState(): PageState {
	return useSyncExternalStore(subscribe, () => state);
}

export function usePageEditor(): Editor | null {
	return usePageState().editor;
}

export function useSceneCharacters(): string[] {
	return usePageState().sceneCharacters;
}
