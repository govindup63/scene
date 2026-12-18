import { createAuthClient } from "better-auth/client";
import { ApiError } from "./api";

export const authClient = createAuthClient({
	// Looked up on each call so the current global fetch is used (tests replace it).
	fetchOptions: { customFetchImpl: (input, init) => fetch(input, init) },
});

interface AuthFailure {
	status: number;
	statusText: string;
	message?: string;
	code?: string;
	error?: { code?: string; message?: string };
}

const codeForStatus: Record<number, string> = {
	400: "invalid_request",
	401: "unauthenticated",
	403: "forbidden",
	404: "not_found",
	409: "conflict",
	422: "invalid_request",
};

function toApiError(failure: AuthFailure): ApiError {
	const message =
		failure.error?.message ??
		failure.message ??
		(failure.statusText || "Something went wrong.");
	const code =
		failure.error?.code ?? codeForStatus[failure.status] ?? "unknown";
	return new ApiError(failure.status, code, message);
}

async function unwrap<T>(
	call: Promise<{ data: T | null; error: AuthFailure | null }>,
) {
	let result: { data: T | null; error: AuthFailure | null };
	try {
		result = await call;
	} catch {
		throw new ApiError(
			0,
			"network_error",
			"Could not reach the server. Check your connection.",
		);
	}
	if (result.error) throw toApiError(result.error);
	return result.data;
}

export function signIn(input: { email: string; password: string }) {
	return unwrap(authClient.signIn.email(input));
}

export function signUp(input: {
	name: string;
	email: string;
	password: string;
	inviteToken?: string | null;
}) {
	const { inviteToken, ...body } = input;
	const headers: Record<string, string> = inviteToken
		? { "X-Scene-Invite": inviteToken }
		: {};
	return unwrap(
		authClient.signUp.email({ ...body, fetchOptions: { headers } }),
	);
}

export function signOut() {
	return unwrap(authClient.signOut());
}

export function getSession() {
	return unwrap(authClient.getSession());
}
