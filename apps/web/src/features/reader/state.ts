import type { ProjectReaderState } from "@scene/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { api } from "../../lib/api";
import { useSession } from "../auth/session";
import { useProject } from "../projects/ProjectContext";

export const readerKeys = {
	instance: ["reader"] as const,
	project: (projectId: string) => ["project", projectId, "reader"] as const,
	admin: ["admin", "reader"] as const,
	adminModels: ["admin", "reader", "models"] as const,
	adminUsage: ["admin", "reader", "usage"] as const,
	notesCount: (projectId: string) =>
		["project", projectId, "reader", "notes"] as const,
};

// Where the Reader shows in a project. `none`: nowhere at all. `setup`: no model is connected
// and this person is an admin, so the toolbar button explains how to connect one. `reader`: a
// model is connected, and the panel has a Reader tab for every member.
export type ReaderPresence = "none" | "setup" | "reader";

export function useProjectReader() {
	const { project } = useProject();
	const session = useSession();
	const isAdmin = session.status === "signed-in" && session.me.isAdmin;
	const query = useQuery({
		queryKey: readerKeys.project(project.id),
		queryFn: () => api.reader.project(project.id),
		retry: false,
	});
	const state = query.data;
	let presence: ReaderPresence = "none";
	if (state?.connected) presence = "reader";
	else if (state && isAdmin) presence = "setup";
	return { state, presence, pending: query.isPending };
}

export function useSetReaderEnabled() {
	const { project } = useProject();
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (enabled: boolean) =>
			api.reader.setEnabled(project.id, enabled),
		onSuccess: (state: ProjectReaderState) =>
			queryClient.setQueryData(readerKeys.project(project.id), state),
	});
}

function subscribeOnline(listener: () => void) {
	window.addEventListener("online", listener);
	window.addEventListener("offline", listener);
	return () => {
		window.removeEventListener("online", listener);
		window.removeEventListener("offline", listener);
	};
}

export function useOnline(): boolean {
	return useSyncExternalStore(subscribeOnline, () => navigator.onLine);
}
