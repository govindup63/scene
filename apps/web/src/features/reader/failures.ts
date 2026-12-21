import { isApiError } from "../../lib/api";

// One sentence in the panel, with Try again where trying again could help (DESIGN.md, The
// Reader, When it goes wrong).
export interface Failure {
	sentence: string;
	retry: boolean;
	// Access or the project's switch changed: the panel reads the Reader's state again.
	stale?: true;
}

export const SENTENCES = {
	unreachable:
		"The Reader could not reach the model. Your script is unaffected.",
	declined: "The Reader declined to answer that.",
	rejected:
		"The connection to the model failed. An admin can fix it in settings.",
	limit: "This instance has reached its limit for the month.",
	offline: "The Reader needs a connection. Your notes are still here.",
	off: "The Reader is off for this project.",
	forbidden: "You no longer have access to this project.",
} as const;

const UNREACHABLE: Failure = { sentence: SENTENCES.unreachable, retry: true };
export const OFFLINE: Failure = { sentence: SENTENCES.offline, retry: true };

export function isOnline(): boolean {
	return typeof navigator === "undefined" || navigator.onLine !== false;
}

// From an error code in the contract and the server's message. The server writes the Reader's
// own errors as the sentences in DESIGN.md, so its message is shown; a rejected key arrives as
// reader_unavailable with its own sentence, and trying again cannot fix it.
export function failureForCode(code: string, message = ""): Failure {
	switch (code) {
		case "reader_unavailable":
			return message === SENTENCES.rejected
				? { sentence: SENTENCES.rejected, retry: false }
				: { sentence: message || SENTENCES.unreachable, retry: true };
		case "reader_declined":
			return { sentence: message || SENTENCES.declined, retry: false };
		case "reader_limit":
			return { sentence: message || SENTENCES.limit, retry: false };
		case "reader_off":
		case "reader_not_connected":
			return { sentence: message || SENTENCES.off, retry: false, stale: true };
		case "forbidden":
			return {
				sentence: message || SENTENCES.forbidden,
				retry: false,
				stale: true,
			};
		case "network_error":
			return isOnline() ? UNREACHABLE : OFFLINE;
		default:
			return UNREACHABLE;
	}
}

export function failureFor(error: unknown): Failure {
	if (!isOnline()) return OFFLINE;
	if (isApiError(error)) return failureForCode(error.code, error.message);
	// A stream cut off before its end, or anything unforeseen.
	return UNREACHABLE;
}
