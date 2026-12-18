import { type Action, can } from "@scene/shared";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";

export function useProjectQuery(projectId: string) {
	return useQuery({
		queryKey: queryKeys.project(projectId),
		queryFn: () => api.projects.get(projectId),
	});
}

export function useProjectRole(projectId: string) {
	const query = useProjectQuery(projectId);
	const role = query.data?.role ?? null;
	return {
		role,
		canEdit: role ? can(role, "edit") : false,
		can: (action: Action) => (role ? can(role, action) : false),
		isPending: query.isPending,
		error: query.error,
	};
}
