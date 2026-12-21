import { boardDocName } from "@scene/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useState,
} from "react";
import { Link } from "react-router";
import { Button } from "../../components/Button";
import { IconButton } from "../../components/IconButton";
import { Skeleton } from "../../components/Skeleton";
import { useToast } from "../../components/toast";
import { Busy, errorMessage } from "../../components/ui";
import { api } from "../../lib/api";
import { useCollabDoc } from "../../lib/collab";
import { isShortcut } from "../../lib/keys";
import { queryKeys } from "../../lib/query-keys";
import {
	type BoardStore,
	createBoardStore,
	type DeskItem,
	useBoardItems,
} from "../desk/store";
import { completionState } from "../page/completion";
import { usePageState, useSceneCharacters } from "../page/context";
import { MARGIN_SHORTCUT } from "../page/shortcuts";
import { useProject } from "../projects/ProjectContext";
import { InterviewButton } from "../reader/interview/InterviewButton";
import { hasSuggestion } from "../reader/pencil/suggestion";
import { useProjectReader } from "../reader/state";
import { placeFrame } from "./frame";
import { useCharacters } from "./queries";
import { displayName, type MarginEntry, marginEntries } from "./summary";

const marginKey = (projectId: string) => `scene:page:margin:${projectId}`;

function readOpen(projectId: string): boolean {
	try {
		return localStorage.getItem(marginKey(projectId)) === "open";
	} catch {
		return false;
	}
}

export function writeMarginOpen(projectId: string, open: boolean) {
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
			writeMarginOpen(projectId, !current);
			return !current;
		});
	}, [projectId]);
	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			if (isShortcut(event, MARGIN_SHORTCUT)) {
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
	interview = false,
}: {
	projectId: string;
	entries: MarginEntry[];
	canEdit: boolean;
	creating: string | null;
	onCreate: (name: string) => void;
	// The Reader is on and this person can use it, so each character can be interviewed.
	interview?: boolean;
}) {
	if (entries.length === 0) {
		return (
			<p className="px-4 py-4 text-body text-muted">
				Nobody speaks in this scene yet.
			</p>
		);
	}
	return (
		<div className="flex flex-col">
			{entries.map((entry) => (
				<section
					key={entry.name}
					aria-label={entry.name}
					className="flex flex-col gap-3 border-t border-rule px-4 py-4 first:border-t-0"
				>
					<div className="flex items-center gap-2">
						<h3 className="min-w-0 flex-1 truncate font-script text-body font-bold text-ink">
							{entry.name}
						</h3>
						{interview && entry.character ? (
							<InterviewButton
								characterId={entry.character.id}
								name={entry.character.name}
								className="-my-1"
							/>
						) : null}
						{entry.boardId ? (
							<Link
								to={`/p/${projectId}/desk/${entry.boardId}${entry.frameId ? `?focus=${entry.frameId}` : ""}`}
								aria-label={`Open ${entry.name} on the Desk`}
								className="shrink-0 rounded-control text-small text-ink-2 underline decoration-rule-strong underline-offset-2 hover:text-ink hover:decoration-ink"
							>
								On the Desk
							</Link>
						) : null}
					</div>
					{entry.character ? (
						<CharacterNotes entry={entry} />
					) : (
						<div className="flex flex-col items-start gap-2">
							<p className="text-small text-muted">Not a character yet.</p>
							{canEdit ? (
								<Button
									variant="secondary"
									size="sm"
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
	if (entry.loading) {
		return (
			<Busy label="Loading notes" className="flex flex-col gap-2">
				<Skeleton className="h-9" />
				<Skeleton className="h-9 w-3/4" />
			</Busy>
		);
	}
	if (!entry.boardId)
		return <p className="text-small text-muted">Not on any board.</p>;
	if (entry.notes.length === 0 && entry.images.length === 0) {
		return (
			<p className="text-small text-muted">
				No notes or images in their frame yet.
			</p>
		);
	}
	return (
		<>
			{entry.notes.length > 0 ? (
				<ul className="flex flex-col gap-2">
					{entry.notes.map((note, index) => (
						<li
							// Notes have no identity of their own here and are only read.
							// biome-ignore lint/suspicious/noArrayIndexKey: see above
							key={index}
							className="rounded-control border border-rule border-t-2 border-t-rule-strong bg-raised px-3 py-2 text-small whitespace-pre-wrap text-ink-2"
						>
							{note}
						</li>
					))}
				</ul>
			) : null}
			{entry.images.length > 0 ? (
				<div className="flex flex-wrap gap-2">
					{entry.images.map((image) => (
						<a
							key={image.id}
							href={api.files.url(image.fileId)}
							target="_blank"
							rel="noreferrer"
							className="rounded-control"
						>
							<img
								src={api.files.url(image.fileId)}
								alt={image.fileName}
								loading="lazy"
								className="size-14 rounded-control border border-rule object-cover"
							/>
						</a>
					))}
				</div>
			) : null}
		</>
	);
}

// The margin's frame: beside the page, or over the canvas as a drawer on narrow windows. The
// Reader shares it, with its own `label` and a `header` in place of the margin's title.
export function MarginPanel({
	drawer,
	onClose,
	label = "Margin",
	header = <h2 className="text-label text-ink">In this scene</h2>,
	children,
}: {
	drawer: boolean;
	onClose: () => void;
	label?: string;
	header?: ReactNode;
	children: ReactNode;
}) {
	const { editor } = usePageState();
	useEffect(() => {
		if (!drawer) return;
		// The script editor marks every Escape as handled, so for a key pressed in the script the
		// script's own uses of Escape (a completion list, a blue pencil suggestion) are looked for
		// before it sees the key.
		function inScript(event: KeyboardEvent) {
			return (
				editor !== null &&
				event.target instanceof Node &&
				editor.view.dom.contains(event.target)
			);
		}
		function onScriptKey(event: KeyboardEvent) {
			if (event.key !== "Escape" || !editor || !inScript(event)) return;
			if (completionState(editor.state) || hasSuggestion(editor.state)) return;
			onClose();
		}
		function onKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape" && !event.defaultPrevented && !inScript(event))
				onClose();
		}
		document.addEventListener("keydown", onScriptKey, true);
		document.addEventListener("keydown", onKeyDown);
		return () => {
			document.removeEventListener("keydown", onScriptKey, true);
			document.removeEventListener("keydown", onKeyDown);
		};
	}, [drawer, onClose, editor]);
	return (
		<aside
			aria-label={label}
			data-drawer={drawer}
			className={`flex w-72 shrink-0 animate-panel-in flex-col overflow-y-auto border-l border-rule bg-surface ${drawer ? "absolute inset-y-0 right-0 z-floating shadow-overlay" : ""}`}
		>
			<div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-rule pr-2 pl-4">
				{header}
				{drawer ? (
					<IconButton
						label={`Close ${label.toLowerCase()}`}
						shortcut="Escape"
						size="sm"
						icon={<X size={16} strokeWidth={1.5} />}
						onClick={onClose}
					/>
				) : null}
			</div>
			{children}
		</aside>
	);
}

const NEW_BOARD_NAME = "Characters";

// The characters who speak in the scene holding the cursor, with what the Desk knows about them:
// the margin's content, without its frame. It is the Scene tab of the right-hand panel.
export function MarginBody() {
	const { project, canEdit } = useProject();
	const projectId = project.id;
	const names = useSceneCharacters();
	const characters = useCharacters(projectId);
	const { state: reader } = useProjectReader();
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
			toast(errorMessage(error), "error");
		} finally {
			setCreating(null);
		}
	}

	return (
		<>
			{boardIds.map((boardId) => (
				<BoardReader key={boardId} boardId={boardId} onRead={onRead} />
			))}
			<MarginList
				projectId={projectId}
				entries={entries}
				canEdit={canEdit}
				creating={creating}
				onCreate={(name) => void create(name)}
				interview={reader?.canUse === true}
			/>
		</>
	);
}
