import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useRef, useState } from "react";
import { NavLink, useNavigate } from "react-router";
import { useToast } from "../../components/toast";
import { Button, errorMessage, inputClass, Modal } from "../../components/ui";
import { api } from "../../lib/api";
import type { Board } from "../../lib/api-types";
import { queryKeys } from "../../lib/query-keys";
import { forgetBoard } from "./last-board";

const linkClass = ({ isActive }: { isActive: boolean }) =>
	`block min-w-0 flex-1 truncate rounded-md px-2.5 py-1.5 text-sm ${isActive ? "bg-accent-soft text-ink" : "text-ink-soft hover:bg-rule/50 hover:text-ink"}`;

const iconButton =
	"rounded px-1.5 py-0.5 text-xs text-muted hover:bg-rule/60 hover:text-ink disabled:invisible";

function NameForm({
	initial,
	onSubmit,
	onCancel,
	pending,
}: {
	initial: string;
	onSubmit: (name: string) => void;
	onCancel: () => void;
	pending: boolean;
}) {
	const [name, setName] = useState(initial);
	// Enter and the blur that may follow it must not submit twice.
	const submitted = useRef(false);
	function submit(event?: FormEvent) {
		event?.preventDefault();
		if (submitted.current) return;
		submitted.current = true;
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
						onCancel();
					}
				}}
				className={`${inputClass} py-1 text-sm`}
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
	const listKey = queryKeys.boards(projectId);
	const refresh = () => queryClient.invalidateQueries({ queryKey: listKey });
	const onError = (error: unknown) => toast(errorMessage(error));

	const create = useMutation({
		mutationFn: (name: string) => api.boards.create(projectId, name),
		onSuccess: (board) => {
			queryClient.setQueryData<Board[]>(listKey, (old) => [
				...(old ?? []),
				board,
			]);
			setCreating(false);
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

	return (
		<aside className="flex w-60 shrink-0 flex-col gap-2 border-r border-rule bg-paper px-2 py-4">
			<h2 className="px-2.5 text-xs font-medium tracking-wide text-muted uppercase">
				Boards
			</h2>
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
										onSubmit={(name) => rename.mutate({ id: board.id, name })}
									/>
								</div>
							) : (
								<>
									<NavLink
										to={`/p/${projectId}/desk/${board.id}`}
										className={linkClass}
									>
										{board.name}
									</NavLink>
									{canEdit ? (
										<div className="flex shrink-0 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
											<button
												type="button"
												aria-label={`Rename ${board.name}`}
												title="Rename"
												className={iconButton}
												onClick={() => setRenaming(board.id)}
											>
												✎
											</button>
											<button
												type="button"
												aria-label={`Move ${board.name} up`}
												title="Move up"
												disabled={index === 0 || reorder.isPending}
												className={iconButton}
												onClick={() => {
													const previous = boards[index - 1];
													if (previous) reorder.mutate([board, previous]);
												}}
											>
												↑
											</button>
											<button
												type="button"
												aria-label={`Move ${board.name} down`}
												title="Move down"
												disabled={
													index === boards.length - 1 || reorder.isPending
												}
												className={iconButton}
												onClick={() => {
													const next = boards[index + 1];
													if (next) reorder.mutate([board, next]);
												}}
											>
												↓
											</button>
											<button
												type="button"
												aria-label={`Delete ${board.name}`}
												title="Delete"
												className={`${iconButton} hover:text-danger`}
												onClick={() => setDeleting(board)}
											>
												×
											</button>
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
						onSubmit={(name) => create.mutate(name)}
					/>
				) : (
					<Button
						variant="quiet"
						className="justify-start"
						onClick={() => setCreating(true)}
					>
						New board
					</Button>
				)
			) : null}
			<Modal
				open={deleting !== null}
				onOpenChange={(open) => {
					if (!open) setDeleting(null);
				}}
				title={`Delete ${deleting?.name ?? ""}?`}
				description="Everything on this board is removed for everyone in the project. This cannot be undone."
			>
				<div className="flex justify-end gap-2">
					<Button onClick={() => setDeleting(null)}>Cancel</Button>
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
			</Modal>
		</aside>
	);
}
