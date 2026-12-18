import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api";
import type { Character } from "../../lib/api-types";
import { queryKeys } from "../../lib/query-keys";

const NONE: Character[] = [];

// The project's characters. The server's `characters-changed` message refetches them.
export function useCharacters(projectId: string): Character[] {
	const query = useQuery({
		queryKey: queryKeys.characters(projectId),
		queryFn: () => api.characters.list(projectId),
	});
	return query.data ?? NONE;
}
