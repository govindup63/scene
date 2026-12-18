export type DocKind = "script" | "board";

export function scriptDocName(projectId: string): string {
	return `script.${projectId}`;
}

export function boardDocName(boardId: string): string {
	return `board.${boardId}`;
}

const docNamePattern = /^(script|board)\.([A-Za-z0-9_-]+)$/;

export function parseDocName(
	name: string,
): { kind: DocKind; id: string } | null {
	const match = docNamePattern.exec(name);
	if (!match) return null;
	return { kind: match[1] as DocKind, id: match[2] as string };
}
