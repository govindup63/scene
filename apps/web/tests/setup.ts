import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// A full run shares the machine with every other workspace's tests, so a page can take several
// times longer to settle than it does alone. findBy and waitFor wait this long before failing.
configure({ asyncUtilTimeout: 4000 });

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

// jsdom has no matchMedia. Pages read the system theme through it; tests that care stub their own.
window.matchMedia = (media: string) =>
	({
		matches: false,
		media,
		addEventListener: () => {},
		removeEventListener: () => {},
	}) as unknown as MediaQueryList;

// jsdom has neither of these. A download releases its address a second after the click, which can
// be after the test that stubbed them has put the originals back.
URL.createObjectURL ??= () => "blob:test";
URL.revokeObjectURL ??= () => {};

afterEach(() => {
	cleanup();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});
