// Per-browser preferences: the last board opened in each project, each board's view, and whether
// the board list is collapsed.
// Storage can be unavailable (private windows, blocked cookies); the Desk then uses defaults.

function read(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

function write(key: string, value: string | null) {
	try {
		if (value === null) localStorage.removeItem(key);
		else localStorage.setItem(key, value);
	} catch {
		// Not remembering is fine.
	}
}

const lastBoardKey = (projectId: string) =>
	`scene:desk:last-board:${projectId}`;
const viewKey = (boardId: string) => `scene:desk:view:${boardId}`;

export function lastBoard(projectId: string): string | null {
	return read(lastBoardKey(projectId));
}

export function rememberBoard(projectId: string, boardId: string) {
	write(lastBoardKey(projectId), boardId);
}

export function forgetBoard(projectId: string, boardId: string) {
	if (lastBoard(projectId) === boardId) write(lastBoardKey(projectId), null);
	write(viewKey(boardId), null);
}

export type BoardViewMode = "free" | "document";

export function storedView(boardId: string): BoardViewMode {
	return read(viewKey(boardId)) === "document" ? "document" : "free";
}

export function storeView(boardId: string, view: BoardViewMode) {
	write(viewKey(boardId), view);
}

const railKey = "scene:desk:rail-collapsed";

export function railCollapsed(): boolean {
	return read(railKey) === "true";
}

export function storeRailCollapsed(collapsed: boolean) {
	write(railKey, collapsed ? "true" : null);
}
