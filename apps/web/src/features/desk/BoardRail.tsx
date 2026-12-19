import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
	ArrowDown,
	ArrowUp,
	PanelLeftClose,
	PanelLeftOpen,
	Pencil,
	Plus,
	X,
} from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { NavLink, useNavigate } from "react-router";
import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { IconButton } from "../../components/IconButton";
import { useToast } from "../../components/toast";
import { errorMessage } from "../../components/ui";
import { api } from "../../lib/api";
import type { Board } from "../../lib/api-types";
import { queryKeys } from "../../lib/query-keys";
import { forgetBoard, railCollapsed, storeRailCollapsed } from "./last-board";

const linkClass = ({ isActive }: { isActive: boolean }) =>
	`block min-w-0 flex-1 truncate rounded-control px-2 py-1.5 text-label hover:transition-colors hover:duration-press ${isActive ? "rounded-l-none bg-mark-tint text-ink shadow-mark-edge" : "text-ink-2 hover:bg-ink/6 hover:text-ink"}`;

const icon = { size: 14, strokeWidth: 1.5 } as const;

function NameForm({
	initial,
	onSubmit,
	onCancel,
	onKeyboardClose,
	pending,
}: {
	initial: string;
	onSubmit: (name: string) => void;
	onCancel: () => void;
	// Closed with Enter or Escape rather than by clicking away, so focus should go back.
	onKeyboardClose: () => void;
	pending: boolean;
}) {
	const [name, setName] = useState(initial);
	// Enter and the blur that may follow it must not submit twice.
	const submitted = useRef(false);
	function submit(event?: FormEvent) {
		event?.preventDefault();
		if (submitted.current) return;
		submitted.current = true;
		if (event) onKeyboardClose();
		const trimmed = name.trim();
		if (!trimmed || trimmed === initial) onCancel();
		else onSubmit(trimmed);
	}
	return (
		<form onSubmit={submit} className="px-1 py-0.5">
			<input
				aria-label="Board name"
				// biome-ignore lint/a11y/noAutofocus: the field appears because the writer asked for it
				autoFocus
				value={name}
				maxLength={200}
				disabled={pending}
				onChange={(event) => setName(event.target.value)}
				onBlur={() => submit()}
				onKeyDown={(event) => {
					if (event.key === "Escape") {
						submitted.current = true;
						onKeyboardClose();
						onCancel();
					}
				}}
				className="field-control h-7"
			/>
		</form>
	);
}

export function BoardRail({
	projectId,
	boards,
	canEdit,
	currentId,
}: {
	projectId: string;
	boards: Board[];
	canEdit: boolean;
	currentId: string | undefined;
}) {
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const toast = useToast();
	const [creating, setCreating] = useState(false);
	const [renaming, setRenaming] = useState<string | null>(null);
	const [deleting, setDeleting] = useState<Board | null>(null);
	const [collapsed, setCollapsed] = useState(railCollapsed);
	const railRef = useRef<HTMLElement>(null);
	// What gets focus once a name field closes from the keyboard: "new" for the New board
	// button, or a board's id for its link.
	const refocus = useRef<string | null>(null);
	useEffect(() => {
		const target = refocus.current;
		if (!target || creating || renaming) return;
		const element = railRef.current?.querySelector<HTMLElement>(
			target === "new" ? "[data-new-board]" : `[data-board="${target}"]`,
		);
		if (!element) return;
		refocus.current = null;
		element.focus();
	});
	const listKey = queryKeys.boards(projectId);
	const refresh = () => queryClient.invalidateQueries({ queryKey: listKey });
	const onError = (error: unknown) => toast(errorMessage(error), "error");

	const create = useMutation({
		mutationFn: (name: string) => api.boards.create(projectId, name),
		onSuccess: (board) => {
			queryClient.setQueryData<Board[]>(listKey, (old) => [
				...(old ?? []),
				board,
			]);
			setCreating(false);
			if (refocus.current) refocus.current = board.id;
			navigate(`/p/${projectId}/desk/${board.id}`);
			void refresh();
		},
		onError,
	});

	const rename = useMutation({
		mutationFn: ({ id, name }: { id: string; name: string }) =>
			api.boards.update(id, { name }),
		onSuccess: () => {
			setRenaming(null);
			void refresh();
		},
		onError,
	});

	// The server stores positions as given, so moving a board swaps it with its neighbour.
	const reorder = useMutation({
		mutationFn: ([a, b]: [Board, Board]) =>
			Promise.all([
				api.boards.update(a.id, { position: b.position }),
				api.boards.update(b.id, { position: a.position }),
			]),
		onSettled: refresh,
		onError,
	});

	const remove = useMutation({
		mutationFn: (board: Board) => api.boards.remove(board.id),
		onSuccess: (_result, board) => {
			setDeleting(null);
			forgetBoard(projectId, board.id);
			queryClient.setQueryData<Board[]>(listKey, (old) =>
				old?.filter((b) => b.id !== board.id),
			);
			if (board.id === currentId) navigate(`/p/${projectId}/desk`);
			void refresh();
		},
		onError,
	});

	function collapse(next: boolean) {
		setCollapsed(next);
		storeRailCollapsed(next);
	}

	if (collapsed) {
		return (
			<aside className="flex w-12 shrink-0 flex-col border-r border-rule bg-surface">
				<div className="flex h-11 shrink-0 items-center justify-center border-b border-rule">
					<IconButton
						label="Show boards"
						tooltipSide="right"
						size="sm"
						icon={<PanelLeftOpen size={16} strokeWidth={1.5} />}
						onClick={() => collapse(false)}
					/>
				</div>
			</aside>
		);
	}

	return (
		<aside
			ref={railRef}
			className="flex w-52 shrink-0 flex-col border-r border-rule bg-surface"
		>
			<div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-rule pr-2 pl-4">
				<h2 className="text-label text-ink">Boards</h2>
				<IconButton
					label="Hide boards"
					tooltipSide="right"
					size="sm"
					icon={<PanelLeftClose size={16} strokeWidth={1.5} />}
					onClick={() => collapse(true)}
				/>
			</div>
			<div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 pt-2 pb-4">
				<nav aria-label="Boards">
					<ul className="flex flex-col gap-0.5">
						{boards.map((board, index) => (
							<li key={board.id} className="group flex items-center gap-1">
								{renaming === board.id ? (
									<div className="flex-1">
										<NameForm
											initial={board.name}
											pending={rename.isPending}
											onCancel={() => setRenaming(null)}
											onKeyboardClose={() => {
												refocus.current = board.id;
											}}
											onSubmit={(name) => rename.mutate({ id: board.id, name })}
										/>
									</div>
								) : (
									<>
										<NavLink
											to={`/p/${projectId}/desk/${board.id}`}
											data-board={board.id}
											className={linkClass}
										>
											{board.name}
										</NavLink>
										{canEdit ? (
											<div className="flex w-0 shrink-0 overflow-hidden group-focus-within:w-auto group-hover:w-auto">
												<IconButton
													label={`Rename ${board.name}`}
													size="sm"
													icon={<Pencil {...icon} />}
													className="w-6"
													onClick={() => setRenaming(board.id)}
												/>
												<IconButton
													label={`Move ${board.name} up`}
													size="sm"
													icon={<ArrowUp {...icon} />}
													className="w-6 disabled:invisible"
													disabled={index === 0 || reorder.isPending}
													onClick={() => {
														const previous = boards[index - 1];
														if (previous) reorder.mutate([board, previous]);
													}}
												/>
												<IconButton
													label={`Move ${board.name} down`}
													size="sm"
													icon={<ArrowDown {...icon} />}
													className="w-6 disabled:invisible"
													disabled={
														index === boards.length - 1 || reorder.isPending
													}
													onClick={() => {
														const next = boards[index + 1];
														if (next) reorder.mutate([board, next]);
													}}
												/>
												<IconButton
													label={`Delete ${board.name}`}
													size="sm"
													icon={<X {...icon} />}
													className="w-6 hover:not-disabled:text-danger"
													onClick={() => setDeleting(board)}
												/>
											</div>
										) : null}
									</>
								)}
							</li>
						))}
					</ul>
				</nav>
				{canEdit ? (
					creating ? (
						<NameForm
							initial=""
							pending={create.isPending}
							onCancel={() => setCreating(false)}
							onKeyboardClose={() => {
								refocus.current = "new";
							}}
							onSubmit={(name) => create.mutate(name)}
						/>
					) : (
						<Button
							variant="ghost"
							size="sm"
							data-new-board
							className="justify-start"
							icon={<Plus {...icon} />}
							onClick={() => setCreating(true)}
						>
							New board
						</Button>
					)
				) : null}
			</div>
			<Dialog
				open={deleting !== null}
				onOpenChange={(open) => {
					if (!open) setDeleting(null);
				}}
				title={`Delete ${deleting?.name ?? ""}?`}
				description="Everything on this board is removed for everyone in the project. This cannot be undone."
			>
				<div className="flex justify-end gap-2">
					<Button variant="ghost" onClick={() => setDeleting(null)}>
						Cancel
					</Button>
					<Button
						variant="danger"
						disabled={remove.isPending}
						onClick={() => {
							if (deleting) remove.mutate(deleting);
						}}
					>
						Delete board
					</Button>
				</div>
			</Dialog>
		</aside>
	);
}
