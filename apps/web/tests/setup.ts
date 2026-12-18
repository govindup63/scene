import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// jsdom has no IndexedDB and no server to sync with, so pages that open a shared document
// see one that never finishes loading. Tests of the sync itself unmock this.
vi.mock("../src/lib/collab", async () => {
	const Y = await import("yjs");
	return {
		useCollabDoc: () => ({
			doc: new Y.Doc(),
			provider: {},
			status: "connecting",
			ready: false,
			deniedReason: null,
		}),
		userColor: () => "#000000",
	};
});

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});
