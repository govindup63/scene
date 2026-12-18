import { normalizeCharacterName } from "@scene/script";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactFlowInstance, useReactFlow } from "@xyflow/react";
import {
	createContext,
	type FormEvent,
	memo,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { useSearchParams } from "react-router";
import { useToast } from "../../components/toast";
import {
	Button,
	ErrorText,
	errorMessage,
	Modal,
	TextField,
} from "../../components/ui";
import { api, isApiError } from "../../lib/api";
import type { Character } from "../../lib/api-types";
import { useCollabDoc } from "../../lib/collab";
import { queryKeys } from "../../lib/query-keys";
import { useDesk } from "../desk/context";
import { ItemResizer } from "../desk/items/ItemResizer";
import type { DeskNode, DeskNodeProps } from "../desk/items/types";
import {
	type BoardStore,
	type CharacterFrameDeskItem,
	DEFAULT_SIZE,
} from "../desk/store";
import { useProject } from "../projects/ProjectContext";
import { freeSpot } from "./assign";
import { useCharacters } from "./queries";
import { renameInScript } from "./rename";

type Point = { x: number; y: number };

export interface CharacterFrameActions {
	create: () => void;
	rename: (frameId: string) => void;
	remove: (frameIds: string[]) => void;
}

export const CharacterFramesContext =
	createContext<CharacterFrameActions | null>(null);

export function characterName(
	characters: Character[],
	characterRef: string,
): string | null {
	return characters.find((c) => c.id === characterRef)?.name ?? null;
}

// Places a new character frame where it covers nothing, as near `wanted` as it can.
export function placeFrame(
	store: BoardStore,
	characterRef: string,
	wanted?: Point,
): string {
	const size = DEFAULT_SIZE.character;
	const spot = freeSpot(store.getItems(), size, wanted);
	return store.add({ type: "character", characterRef, ...spot, ...size });
}

// While a frame is dragged, the items that belong to it follow on screen. The board stores the
// move once, when the drag ends.
export function carryMembers(
	nodes: DeskNode[],
	dragged: DeskNode[],
): DeskNode[] {
	const offsets = new Map<string, Point>();
	for (const node of dragged) {
		const item = node.data.item;
		if (item.type !== "character") continue;
		offsets.set(item.characterRef, {
			x: node.position.x - item.x,
			y: node.position.y - item.y,
		});
	}
	if (offsets.size === 0) return nodes;
	const draggedIds = new Set(dragged.map((node) => node.id));
	return nodes.map((node) => {
		const item = node.data.item;
		if (item.type === "character" || draggedIds.has(node.id)) return node;
		const offset = item.characterId ? offsets.get(item.characterId) : undefined;
		if (!offset) return node;
		return {
			...node,
			position: { x: item.x + offset.x, y: item.y + offset.y },
		};
	});
}

export function CharacterName({ characterRef }: { characterRef: string }) {
	const { project } = useProject();
	const name = characterName(useCharacters(project.id), characterRef);
	return name ?? <span className="text-muted italic">Deleted character</span>;
}

export const CharacterFrameNode = memo(function CharacterFrameNode({
	id,
	data,
	selected,
}: DeskNodeProps) {
	const { canEdit } = useDesk();
	const { project } = useProject();
	const actions = useContext(CharacterFramesContext);
	const characters = useCharacters(project.id);
	const item = data.item;
	if (item.type !== "character") return null;
	const name = characterName(characters, item.characterRef);
	return (
		<>
			<div className="pointer-events-auto">
				<ItemResizer
					id={id}
					selected={selected}
					minWidth={160}
					minHeight={120}
				/>
			</div>
			<div
				data-testid="character-frame"
				className={`h-full w-full rounded-lg border-2 border-dashed ${selected ? "border-accent" : "border-ink-soft/40"}`}
			>
				<div className="pointer-events-auto flex w-fit max-w-full items-center gap-2 rounded-br-md rounded-tl-md bg-sheet/90 px-3 py-1.5">
					<span
						className={`truncate font-serif text-xl ${name ? "text-ink" : "text-muted italic"}`}
					>
						{name ?? "Deleted character"}
					</span>
					{canEdit && actions ? (
						<span className="nodrag flex gap-1">
							{name ? (
								<button
									type="button"
									aria-label={`Rename ${name}`}
									title="Rename"
									onClick={() => actions.rename(id)}
									className="rounded px-1.5 py-0.5 text-xs text-muted hover:bg-rule/60 hover:text-ink"
								>
									✎
								</button>
							) : null}
							<button
								type="button"
								aria-label={`Delete ${name ?? "frame"}`}
								title="Delete"
								onClick={() => actions.remove([id])}
								className="rounded px-1.5 py-0.5 text-xs text-muted hover:bg-rule/60 hover:text-danger"
							>
								×
							</button>
						</span>
					) : null}
				</div>
			</div>
		</>
	);
});

function NameDialog({
	open,
	title,
	description,
	initial,
	submitLabel,
	onSubmit,
	onClose,
}: {
	open: boolean;
	title: string;
	description?: string;
	initial: string;
	submitLabel: string;
	onSubmit: (name: string) => Promise<void>;
	onClose: () => void;
}) {
	const [name, setName] = useState(initial);
	const [error, setError] = useState<unknown>(null);
	const [pending, setPending] = useState(false);
	useEffect(() => {
		if (open) {
			setName(initial);
			setError(null);
		}
	}, [open, initial]);

	async function submit(event: FormEvent) {
		event.preventDefault();
		const trimmed = name.trim();
		if (!trimmed) return;
		setPending(true);
		setError(null);
		try {
			await onSubmit(trimmed);
		} catch (caught) {
			setError(caught);
		} finally {
			setPending(false);
		}
	}

	return (
		<Modal
			open={open}
			onOpenChange={(next) => {
				if (!next) onClose();
			}}
			title={title}
			description={description}
		>
			<form onSubmit={submit} className="flex flex-col gap-4">
				<TextField
					label="Name"
					autoFocus
					value={name}
					maxLength={100}
					onChange={(event) => setName(event.target.value)}
				/>
				<ErrorText error={error} />
				<div className="flex justify-end gap-2">
					<Button onClick={onClose}>Cancel</Button>
					<Button
						type="submit"
						variant="primary"
						disabled={pending || !name.trim()}
					>
						{submitLabel}
					</Button>
				</div>
			</form>
		</Modal>
	);
}

// Opens the script in the background, renames the cues once it has synced with the server, and
// waits for the change to reach the server before letting the document go.
function ScriptRename({
	projectId,
	from,
	to,
	onDone,
}: {
	projectId: string;
	from: string;
	to: string;
	onDone: (count: number) => void;
}) {
	const collab = useCollabDoc(`script.${projectId}`, { presence: false });
	const count = useRef<number | null>(null);
	const synced = collab.status === "saved" || collab.status === "saving";
	useEffect(() => {
		if (count.current === null) {
			if (!synced) return;
			count.current = renameInScript(
				collab.doc.getXmlFragment("content"),
				from,
				to,
			);
		}
		if (collab.status === "saved" && collab.provider.unsyncedChanges === 0)
			onDone(count.current);
	}, [synced, collab, from, to, onDone]);
	return (
		<p role="status" className="text-sm text-muted">
			{count.current === null ? "Opening the script…" : "Saving the script…"}
		</p>
	);
}

type RenameState =
	| { step: "name"; frameId: string; character: Character }
	| { step: "script"; from: string; to: string; running: boolean };

export function useCharacterFrameActions({
	store,
	projectId,
	boardId,
	viewCentre,
}: {
	store: BoardStore;
	projectId: string;
	boardId: string;
	viewCentre: () => Point;
}): { actions: CharacterFrameActions; dialogs: ReactNode } {
	const queryClient = useQueryClient();
	const toast = useToast();
	const characters = useCharacters(projectId);
	const { fitBounds } = useReactFlow();
	const [creating, setCreating] = useState(false);
	const [renaming, setRenaming] = useState<RenameState | null>(null);
	const [deleting, setDeleting] = useState<CharacterFrameDeskItem[]>([]);
	const [deletePending, setDeletePending] = useState(false);
	const refresh = useCallback(
		() =>
			queryClient.invalidateQueries({
				queryKey: queryKeys.characters(projectId),
			}),
		[queryClient, projectId],
	);

	const frames = useCallback(
		(ids: string[]) =>
			ids
				.map((id) => store.get(id))
				.filter(
					(item): item is CharacterFrameDeskItem => item?.type === "character",
				),
		[store],
	);

	const actions = useMemo<CharacterFrameActions>(
		() => ({
			create: () => setCreating(true),
			rename: (frameId) => {
				const frame = frames([frameId])[0];
				const character = characters.find((c) => c.id === frame?.characterRef);
				if (frame && character)
					setRenaming({ step: "name", frameId, character });
			},
			remove: (frameIds) => setDeleting(frames(frameIds)),
		}),
		[frames, characters],
	);

	async function create(name: string) {
		const character = await api.characters.create(projectId, {
			name,
			boardId,
		});
		const centre = viewCentre();
		const size = DEFAULT_SIZE.character;
		const id = placeFrame(store, character.id, {
			x: Math.round(centre.x - size.w / 2),
			y: Math.round(centre.y - size.h / 2),
		});
		setCreating(false);
		void refresh();
		const frame = store.get(id);
		if (frame)
			void fitBounds(
				{ x: frame.x, y: frame.y, width: frame.w, height: frame.h },
				{ padding: "15%", duration: 200 },
			);
	}

	async function rename(name: string) {
		if (renaming?.step !== "name") return;
		const from = renaming.character.name;
		await api.characters.update(renaming.character.id, { name });
		void refresh();
		if (normalizeCharacterName(from) === normalizeCharacterName(name)) {
			setRenaming(null);
			return;
		}
		setRenaming({ step: "script", from, to: name, running: false });
	}

	async function confirmDelete() {
		setDeletePending(true);
		try {
			for (const frame of deleting) {
				try {
					await api.characters.remove(frame.characterRef);
				} catch (error) {
					// Someone else may have deleted the character already; the frame still goes.
					if (!isApiError(error, "not_found")) throw error;
				}
			}
			store.remove(deleting.map((frame) => frame.id));
			setDeleting([]);
			void refresh();
		} catch (error) {
			toast(errorMessage(error));
		} finally {
			setDeletePending(false);
		}
	}

	const onScriptDone = useCallback(
		(count: number) => {
			setRenaming(null);
			toast(
				count === 1
					? "Updated 1 cue in the script."
					: `Updated ${count} cues in the script.`,
			);
		},
		[toast],
	);

	const deletingNames = deleting.map(
		(frame) => characterName(characters, frame.characterRef) ?? "this frame",
	);

	const dialogs = (
		<>
			<NameDialog
				open={creating}
				title="New character"
				description="A frame for them appears on this board. Anything you place inside it belongs to them."
				initial=""
				submitLabel="Create"
				onSubmit={create}
				onClose={() => setCreating(false)}
			/>
			<NameDialog
				open={renaming?.step === "name"}
				title={`Rename ${renaming?.step === "name" ? renaming.character.name : ""}`}
				initial={renaming?.step === "name" ? renaming.character.name : ""}
				submitLabel="Rename"
				onSubmit={rename}
				onClose={() => setRenaming(null)}
			/>
			<Modal
				open={renaming?.step === "script"}
				onOpenChange={(open) => {
					if (!open) setRenaming(null);
				}}
				title="Update the script too?"
				description={
					renaming?.step === "script"
						? `Change every ${normalizeCharacterName(renaming.from)} cue in the script to ${normalizeCharacterName(renaming.to)}. Extensions such as (V.O.) are kept. Dialogue and action are not changed.`
						: undefined
				}
			>
				{renaming?.step === "script" && renaming.running ? (
					<ScriptRename
						projectId={projectId}
						from={renaming.from}
						to={renaming.to}
						onDone={onScriptDone}
					/>
				) : (
					<div className="flex justify-end gap-2">
						<Button onClick={() => setRenaming(null)}>Leave the script</Button>
						<Button
							variant="primary"
							onClick={() =>
								setRenaming((current) =>
									current?.step === "script"
										? { ...current, running: true }
										: current,
								)
							}
						>
							Update the script
						</Button>
					</div>
				)}
			</Modal>
			<Modal
				open={deleting.length > 0}
				onOpenChange={(open) => {
					if (!open) setDeleting([]);
				}}
				title={`Delete ${deletingNames.join(", ")}?`}
				description="The character is removed from the project. Items inside the frame stay on the board, and the script is not changed."
			>
				<div className="flex justify-end gap-2">
					<Button onClick={() => setDeleting([])}>Cancel</Button>
					<Button
						variant="danger"
						disabled={deletePending}
						onClick={() => void confirmDelete()}
					>
						Delete character
					</Button>
				</div>
			</Modal>
		</>
	);

	return { actions, dialogs };
}

// The item a focus link points at: an item id, or a character id, which means their frame.
export function focusTarget(store: BoardStore, id: string) {
	return (
		store.get(id) ??
		store
			.getItems()
			.find((item) => item.type === "character" && item.characterRef === id)
	);
}

// A link such as `/p/:projectId/desk/:boardId?focus=<itemId or characterId>` opens the board
// centred on that item. The parameter is read once, when the board first shows, and then
// dropped from the URL.
export function useFocusParam(store: BoardStore) {
	const [params, setParams] = useSearchParams();
	const [focus] = useState(() => params.get("focus"));
	const onInit = useCallback(
		(flow: Pick<ReactFlowInstance<DeskNode>, "fitBounds">) => {
			if (!focus) return;
			setParams(
				(current) => {
					const next = new URLSearchParams(current);
					next.delete("focus");
					return next;
				},
				{ replace: true },
			);
			const item = focusTarget(store, focus);
			if (item)
				void flow.fitBounds(
					{ x: item.x, y: item.y, width: item.w, height: item.h },
					{ padding: "15%" },
				);
		},
		[focus, store, setParams],
	);
	return { focusing: focus !== null, onInit };
}
