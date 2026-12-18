import { useQuery } from "@tanstack/react-query";
import { api, isApiError } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";

export function useSession() {
	const query = useQuery({
		queryKey: queryKeys.me,
		queryFn: api.me,
		staleTime: 60_000,
	});
	if (query.data) return { status: "signed-in", me: query.data } as const;
	if (query.isPending) return { status: "loading" } as const;
	if (isApiError(query.error, "unauthenticated"))
		return { status: "signed-out" } as const;
	return { status: "error", error: query.error, retry: query.refetch } as const;
}

export function useInstance() {
	return useQuery({ queryKey: queryKeys.instance, queryFn: api.instance });
}

// Only same-site paths are allowed, so a crafted link cannot send someone to another site.
export function safeNext(next: string | null): string {
	if (!next?.startsWith("/") || next.startsWith("//") || next.startsWith("/\\"))
		return "/";
	return next;
}
