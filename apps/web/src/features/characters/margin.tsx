import { boardDocName } from "@scene/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { useToast } from "../../components/toast";
import { Button, errorMessage } from "../../components/ui";
import { api } from "../../lib/api";
import { useCollabDoc } from "../../lib/collab";
import { queryKeys } from "../../lib/query-keys";
import {
	type BoardStore,
	createBoardStore,
	type DeskItem,
	useBoardItems,
} from "../desk/store";
import { useSceneCharacters } from "../page/context";
import { useProject } from "../projects/ProjectContext";
import { placeFrame } from "./frame";
import { useCharacters } from "./queries";
import { displayName, type MarginEntry, marginEntries } from "./summary";

const isMac =
	typeof navigator !== "undefined" &&
	/Mac|iP(hone|[oa]d)/.test(navigator.platform);

export const MARGIN_SHORTCUT = isMac ? "⌘\\" : "Ctrl+\\";

const marginKey = (projectId: string) => `scene:page:margin:${projectId}`;

function readOpen(projectId: string): boolean {
	try {
		return localStorage.getItem(marginKey(projectId)) === "open";
	} catch {
		return false;
	}
}

function writeOpen(projectId: string, open: boolean) {
	try {
		localStorage.setItem(marginKey(projectId), open ? "open" : "closed");
	} catch {
		// Not remembering is fine.
	}
}

// Whether the margin beside the Page is open, remembered per project in this browser.
// Mod+\ toggles it from anywhere on the page.
export function useMarginOpen(projectId: string): [boolean, () => void] {
	const [open, setOpen] = useState(() => readOpen(projectId));
	const toggle = useCallback(() => {
		setOpen((current) => {
			writeOpen(projectId, !current);
			return !current;
		});
	}, [projectId]);
	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			if ((event.metaKey || event.ctrlKey) && event.key === "\\") {
				event.preventDefault();
				toggle();
			}
		}
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, [toggle]);
	return [open, toggle];
}

interface BoardRead {
	store: BoardStore;
	items: DeskItem[];
	// The server's copy has arrived, not only the one stored in this browser.
	synced: boolean;
}

// Opens one board in the background and reports its items as they change. Nothing is written
// to the board here except a frame for a character created from the margin.
function BoardReader({
	boardId,
	onRead,
}: {
	boardId: string;
	onRead: (boardId: string, read: BoardRead | null) => void;
}) {
	const collab = useCollabDoc(boardDocName(boardId), { presence: false });
	const store = useMemo(() => createBoardStore(collab.doc), [collab.doc]);
	const items = useBoardItems(store);
	const synced = collab.status === "saved" || collab.status === "saving";
	useEffect(() => {
		onRead(boardId, collab.ready ? { store, items, synced } : null);
	}, [boardId, collab.ready, store, items, synced, onRead]);
	useEffect(() => () => onRead(boardId, null), [boardId, onRead]);
	return null;
}

export function MarginList({
	projectId,
	entries,
	canEdit,
	creating,
	onCreate,
}: {
	projectId: string;
	entries: MarginEntry[];
	canEdit: boolean;
	creating: string | null;
	onCreate: (name: string) => void;
}) {
	if (entries.length === 0) {
		return (
			<p className="px-4 text-sm text-muted">
				Nobody speaks in this scene yet.
			</p>
		);
	}
	return (
		<div className="flex flex-col divide-y divide-rule">
			{entries.map((entry) => (
				<section
					key={entry.name}
					aria-label={entry.name}
					className="flex flex-col gap-2 px-4 py-4"
				>
					<div className="flex items-baseline justify-between gap-2">
						<h3 className="truncate font-mono text-sm font-semibold">
							{entry.name}
						</h3>
						{entry.boardId ? (
							<Link
								to={`/p/${projectId}/desk/${entry.boardId}${entry.frameId ? `?focus=${entry.frameId}` : ""}`}
								aria-label={`Open ${entry.name} on the Desk`}
								className="shrink-0 text-xs text-accent hover:underline"
							>
								On the Desk
							</Link>
						) : null}
					</div>
					{entry.character ? (
						<CharacterNotes entry={entry} />
					) : (
						<div className="flex flex-col items-start gap-2">
							<p className="text-sm text-muted">Not a character yet.</p>
							{canEdit ? (
								<Button
									className="px-2.5 py-1 text-xs"
									disabled={creating !== null}
									onClick={() => onCreate(entry.name)}
								>
									Create character
								</Button>
							) : null}
						</div>
					)}
				</section>
			))}
		</div>
	);
}

function CharacterNotes({ entry }: { entry: MarginEntry }) {
	if (entry.loading) return <p className="text-sm text-muted">Loading…</p>;
	if (!entry.boardId)
		return <p className="text-sm text-muted">Not on any board.</p>;
	if (entry.notes.length === 0 && entry.images.length === 0) {
		return (
			<p className="text-sm text-muted">
				No notes or images in their frame yet.
			</p>
		);
	}
	return (
		<>
			{entry.notes.map((note, index) => (
				<p
					// Notes have no identity of their own here and are only read.
					// biome-ignore lint/suspicious/noArrayIndexKey: see above
					key={index}
					className="whitespace-pre-wrap text-sm leading-relaxed text-ink-soft"
				>
					{note}
				</p>
			))}
			{entry.images.length > 0 ? (
				<div className="grid grid-cols-3 gap-1.5">
					{entry.images.map((image) => (
						<a
							key={image.id}
							href={api.files.url(image.fileId)}
							target="_blank"
							rel="noreferrer"
						>
							<img
								src={api.files.url(image.fileId)}
								alt={image.fileName}
								loading="lazy"
								className="aspect-square w-full rounded border border-rule object-cover"
							/>
						</a>
					))}
				</div>
			) : null}
		</>
	);
}

const NEW_BOARD_NAME = "Characters";

// The characters who speak in the scene holding the cursor, with what the Desk knows about them.
export function Margin() {
	const { project, canEdit } = useProject();
	const projectId = project.id;
	const names = useSceneCharacters();
	const characters = useCharacters(projectId);
	const queryClient = useQueryClient();
	const toast = useToast();
	const boardsQuery = useQuery({
		queryKey: queryKeys.boards(projectId),
		queryFn: () => api.boards.list(projectId),
	});
	const firstBoard = useMemo(
		() =>
			[...(boardsQuery.data ?? [])].sort((a, b) => a.position - b.position)[0],
		[boardsQuery.data],
	);
	const [reads, setReads] = useState<ReadonlyMap<string, BoardRead>>(
		() => new Map(),
	);
	const [creating, setCreating] = useState<string | null>(null);
	// A character made from the margin whose frame is placed once their board has loaded.
	const [pendingFrame, setPendingFrame] = useState<{
		characterId: string;
		boardId: string;
	} | null>(null);

	const onRead = useCallback((boardId: string, read: BoardRead | null) => {
		setReads((current) => {
			if (current.get(boardId) === read) return current;
			const next = new Map(current);
			if (read) next.set(boardId, read);
			else next.delete(boardId);
			return next;
		});
	}, []);

	const entries = useMemo(() => {
		const items = new Map<string, DeskItem[]>();
		for (const [boardId, read] of reads) items.set(boardId, read.items);
		return marginEntries(names, characters, items);
	}, [names, characters, reads]);

	const boardIds = useMemo(() => {
		const ids = new Set<string>();
		for (const entry of entries) if (entry.boardId) ids.add(entry.boardId);
		if (pendingFrame) ids.add(pendingFrame.boardId);
		return [...ids];
	}, [entries, pendingFrame]);

	useEffect(() => {
		if (!pendingFrame) return;
		const read = reads.get(pendingFrame.boardId);
		if (!read?.synced) return;
		const placed = read.items.some(
			(item) =>
				item.type === "character" &&
				item.characterRef === pendingFrame.characterId,
		);
		if (!placed) placeFrame(read.store, pendingFrame.characterId);
		setPendingFrame(null);
	}, [pendingFrame, reads]);

	async function create(name: string) {
		setCreating(name);
		try {
			let boardId = firstBoard?.id;
			if (!boardId) {
				const board = await api.boards.create(projectId, NEW_BOARD_NAME);
				boardId = board.id;
				void queryClient.invalidateQueries({
					queryKey: queryKeys.boards(projectId),
				});
			}
			const character = await api.characters.create(projectId, {
				name: displayName(name),
				boardId,
			});
			setPendingFrame({ characterId: character.id, boardId });
			await queryClient.invalidateQueries({
				queryKey: queryKeys.characters(projectId),
			});
		} catch (error) {
			toast(errorMessage(error));
		} finally {
			setCreating(null);
		}
	}

	return (
		<aside
			aria-label="Margin"
			className="sticky top-0 max-h-screen w-72 shrink-0 overflow-y-auto border-l border-rule py-4"
		>
			<h2 className="px-4 pb-2 font-sans text-xs font-semibold tracking-wide text-muted uppercase">
				In this scene
			</h2>
			{boardIds.map((boardId) => (
				<BoardReader key={boardId} boardId={boardId} onRead={onRead} />
			))}
			<MarginList
				projectId={projectId}
				entries={entries}
				canEdit={canEdit}
				creating={creating}
				onCreate={(name) => void create(name)}
			/>
		</aside>
	);
}
