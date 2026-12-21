import type { ErrorCode, ReaderErrorCode } from "@scene/shared";
import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { z } from "zod";

const statusByCode: Record<ErrorCode | ReaderErrorCode, ContentfulStatusCode> =
	{
		invalid_request: 400,
		unauthenticated: 401,
		forbidden: 403,
		not_found: 404,
		conflict: 409,
		file_too_large: 413,
		storage_full: 507,
		reader_not_connected: 409,
		reader_off: 409,
		reader_limit: 429,
		reader_unavailable: 502,
		reader_declined: 422,
		reader_nothing_to_read: 422,
	};

export class ApiError extends Error {
	constructor(
		readonly code: ErrorCode | ReaderErrorCode,
		message: string,
		readonly extra: Record<string, unknown> = {},
	) {
		super(message);
	}

	get status(): ContentfulStatusCode {
		return statusByCode[this.code];
	}
}

export const notFound = () => new ApiError("not_found", "Not found");
export const forbidden = (message = "You do not have permission to do this") =>
	new ApiError("forbidden", message);
export const conflict = (message: string) => new ApiError("conflict", message);
export const invalid = (message: string) =>
	new ApiError("invalid_request", message);

export function errorBody(error: ApiError) {
	return {
		error: { code: error.code, message: error.message },
		...error.extra,
	};
}

export function handleError(error: Error, c: Context): Response {
	if (error instanceof ApiError) {
		return c.json(errorBody(error), error.status);
	}
	console.error(error);
	return c.json(
		{ error: { code: "internal", message: "Something went wrong" } },
		500,
	);
}

export async function parseBody<T extends z.ZodType>(
	c: Context,
	schema: T,
): Promise<z.infer<T>> {
	let value: unknown;
	try {
		value = await c.req.json();
	} catch {
		throw invalid("The request body must be JSON");
	}
	const result = schema.safeParse(value);
	if (!result.success) {
		throw invalid(result.error.issues.map((issue) => issue.message).join("; "));
	}
	return result.data;
}

// Postgres reports unique violations as SQLSTATE 23505; drizzle may wrap the driver error.
export function isUniqueViolation(error: unknown): boolean {
	for (
		let e = error;
		e && typeof e === "object";
		e = (e as { cause?: unknown }).cause
	) {
		if ((e as { code?: unknown }).code === "23505") return true;
	}
	return false;
}
