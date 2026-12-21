import { type Action, can, type Role } from "@scene/shared";
import { useQueryClient } from "@tanstack/react-query";
import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useMemo,
} from "react";
import { useNavigate } from "react-router";
import { useToast } from "../../components/toast";
import type { Project, ProjectMessage } from "../../lib/api-types";
import { queryKeys } from "../../lib/query-keys";
import { readerKeys } from "../reader/state";

export interface ProjectContextValue {
	project: Project;
	role: Role;
	userId: string;
	canEdit: boolean;
	can: (action: Action) => boolean;
	// Call with each stateless message the real-time server sends for this project.
	handleMessage: (message: ProjectMessage) => void;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);

export function useProject(): ProjectContextValue {
	const value = useContext(ProjectContext);
	if (!value) throw new Error("useProject must be used inside a project page");
	return value;
}

export function ProjectProvider({
	project,
	role,
	userId,
	children,
}: {
	project: Project;
	role: Role;
	userId: string;
	children: ReactNode;
}) {
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const toast = useToast();
	const projectId = project.id;
	const projectName = project.name;

	const handleMessage = useCallback(
		(message: ProjectMessage) => {
			switch (message.type) {
				case "characters-changed":
					queryClient.invalidateQueries({
						queryKey: queryKeys.characters(projectId),
					});
					break;
				case "boards-changed":
					queryClient.invalidateQueries({
						queryKey: queryKeys.boards(projectId),
					});
					break;
				case "members-changed":
					queryClient.invalidateQueries({
						queryKey: queryKeys.members(projectId),
					});
					queryClient.invalidateQueries({
						queryKey: queryKeys.invitations(projectId),
					});
					break;
				case "access-changed":
					queryClient.invalidateQueries({
						queryKey:
							message.userId === userId
								? queryKeys.project(projectId)
								: queryKeys.members(projectId),
					});
					queryClient.invalidateQueries({ queryKey: queryKeys.projects });
					break;
				case "reader-changed":
					queryClient.invalidateQueries({
						queryKey: readerKeys.project(projectId),
					});
					queryClient.invalidateQueries({ queryKey: readerKeys.instance });
					break;
				case "project-deleted":
					queryClient.removeQueries({ queryKey: queryKeys.project(projectId) });
					queryClient.invalidateQueries({ queryKey: queryKeys.projects });
					toast(`${projectName} was deleted.`);
					navigate("/", { replace: true });
					break;
			}
		},
		[queryClient, navigate, toast, projectId, projectName, userId],
	);

	const value = useMemo<ProjectContextValue>(
		() => ({
			project,
			role,
			userId,
			canEdit: can(role, "edit"),
			can: (action) => can(role, action),
			handleMessage,
		}),
		[project, role, userId, handleMessage],
	);

	return (
		<ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>
	);
}
