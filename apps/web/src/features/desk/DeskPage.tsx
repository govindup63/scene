import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { Navigate, useParams } from "react-router";
import { Skeleton } from "../../components/Skeleton";
import { Busy, ErrorText } from "../../components/ui";
import { api } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import { useProject } from "../projects/ProjectContext";
import { BoardRail } from "./BoardRail";
import { BoardView } from "./BoardView";
import { lastBoard, rememberBoard } from "./last-board";

export function DeskPage() {
	const { project, canEdit } = useProject();
	const boardId = useParams().boardId;
	const query = useQuery({
		queryKey: queryKeys.boards(project.id),
		queryFn: () => api.boards.list(project.id),
	});
	const boards = useMemo(
		() => [...(query.data ?? [])].sort((a, b) => a.position - b.position),
		[query.data],
	);
	const board = boards.find((b) => b.id === boardId);

	useEffect(() => {
		if (board) rememberBoard(project.id, board.id);
	}, [project.id, board]);

	if (query.isPending) {
		return (
			<Busy label="Opening the Desk" className="flex min-h-0 flex-1">
				<div className="flex w-52 shrink-0 flex-col gap-3 border-r border-rule bg-surface px-4.5 pt-5">
					<Skeleton className="h-3 w-14" />
					<Skeleton className="mt-3 h-3 w-24" />
					<Skeleton className="h-3 w-20" />
				</div>
				<div className="flex-1 bg-canvas" />
			</Busy>
		);
	}
	if (query.isError) {
		return (
			<div className="mx-auto max-w-md px-6 py-24">
				<ErrorText error={query.error} />
			</div>
		);
	}

	if (!board && boards.length > 0) {
		const remembered = lastBoard(project.id);
		const target = boards.find((b) => b.id === remembered) ?? boards[0];
		if (target)
			return <Navigate to={`/p/${project.id}/desk/${target.id}`} replace />;
	}

	return (
		<div className="flex min-h-0 flex-1">
			<BoardRail
				projectId={project.id}
				boards={boards}
				canEdit={canEdit}
				currentId={board?.id}
			/>
			<section className="relative flex min-w-0 flex-1 flex-col">
				{board ? (
					<BoardView key={board.id} board={board} />
				) : (
					<p className="px-6 py-24 text-center text-muted">
						{canEdit
							? "This project has no boards. Make one with New board."
							: "This project has no boards yet."}
					</p>
				)}
			</section>
		</div>
	);
}
