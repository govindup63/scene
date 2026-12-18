import type { ErrorCode, Role } from "@scene/shared";
import type {
	AdminUser,
	Board,
	Character,
	CreateCharacterRequest,
	CreateInvitationRequest,
	CreateProjectRequest,
	ErrorBody,
	Instance,
	InstanceSettings,
	Invitation,
	InvitationPreview,
	Me,
	Member,
	Project,
	ProjectSummary,
	ResetLink,
	UpdateBoardRequest,
	UpdateCharacterRequest,
	UpdateProjectRequest,
	UpdateSettingsRequest,
	UpdateUserRequest,
	UploadedFile,
} from "./api-types";

const codeForStatus: Record<number, ErrorCode> = {
	400: "invalid_request",
	401: "unauthenticated",
	403: "forbidden",
	404: "not_found",
	409: "conflict",
	413: "file_too_large",
	507: "storage_full",
};

export class ApiError extends Error {
	readonly status: number;
	readonly code: string;
	readonly maxBytes: number | undefined;

	constructor(
		status: number,
		code: string,
		message: string,
		maxBytes?: number,
	) {
		super(message);
		this.name = "ApiError";
		this.status = status;
		this.code = code;
		this.maxBytes = maxBytes;
	}
}

export function isApiError(error: unknown, code?: string): error is ApiError {
	return (
		error instanceof ApiError && (code === undefined || error.code === code)
	);
}

function isErrorBody(value: unknown): value is ErrorBody {
	if (typeof value !== "object" || value === null || !("error" in value))
		return false;
	const error = (value as { error: unknown }).error;
	return (
		typeof error === "object" &&
		error !== null &&
		typeof (error as { code?: unknown }).code === "string" &&
		typeof (error as { message?: unknown }).message === "string"
	);
}

async function toApiError(response: Response): Promise<ApiError> {
	const text = await response.text();
	let parsed: unknown = null;
	try {
		parsed = text ? JSON.parse(text) : null;
	} catch {
		parsed = null;
	}
	if (isErrorBody(parsed)) {
		return new ApiError(
			response.status,
			parsed.error.code,
			parsed.error.message,
			parsed.maxBytes,
		);
	}
	const code = codeForStatus[response.status] ?? "unknown";
	return new ApiError(
		response.status,
		code,
		response.status >= 500
			? "The server could not answer. Try again in a moment."
			: response.statusText || `Request failed (${response.status})`,
	);
}

type Method = "GET" | "POST" | "PATCH" | "DELETE";

async function request<T>(
	method: Method,
	path: string,
	body?: unknown,
): Promise<T> {
	const headers = new Headers({ accept: "application/json" });
	let payload: BodyInit | undefined;
	if (body instanceof FormData) {
		payload = body;
	} else if (body !== undefined) {
		headers.set("content-type", "application/json");
		payload = JSON.stringify(body);
	}
	let response: Response;
	try {
		response = await fetch(path, {
			method,
			headers,
			body: payload,
			credentials: "include",
		});
	} catch {
		throw new ApiError(
			0,
			"network_error",
			"Could not reach the server. Check your connection.",
		);
	}
	if (!response.ok) throw await toApiError(response);
	if (response.status === 204) return undefined as T;
	const text = await response.text();
	return (text ? JSON.parse(text) : undefined) as T;
}

const seg = encodeURIComponent;

export const api = {
	instance: () => request<Instance>("GET", "/api/instance"),
	me: () => request<{ user: Me }>("GET", "/api/me").then((r) => r.user),

	admin: {
		settings: () => request<InstanceSettings>("GET", "/api/admin/settings"),
		updateSettings: (patch: UpdateSettingsRequest) =>
			request<InstanceSettings>("PATCH", "/api/admin/settings", patch),
		users: () =>
			request<{ users: AdminUser[] }>("GET", "/api/admin/users").then(
				(r) => r.users,
			),
		updateUser: (userId: string, patch: UpdateUserRequest) =>
			request<AdminUser>("PATCH", `/api/admin/users/${seg(userId)}`, patch),
		issueResetLink: (userId: string) =>
			request<ResetLink>("POST", `/api/admin/users/${seg(userId)}/reset-link`),
	},

	passwordReset: {
		lookup: (token: string) =>
			request<{ email: string }>("GET", `/api/password-reset/${seg(token)}`),
		complete: (token: string, newPassword: string) =>
			request<void>("POST", `/api/password-reset/${seg(token)}`, {
				newPassword,
			}),
	},

	projects: {
		list: () =>
			request<{ projects: ProjectSummary[] }>("GET", "/api/projects").then(
				(r) => r.projects,
			),
		create: (input: CreateProjectRequest) =>
			request<{ project: Project }>("POST", "/api/projects", input).then(
				(r) => r.project,
			),
		get: (projectId: string) =>
			request<{ project: Project; role: Role }>(
				"GET",
				`/api/projects/${seg(projectId)}`,
			),
		update: (projectId: string, patch: UpdateProjectRequest) =>
			request<{ project: Project }>(
				"PATCH",
				`/api/projects/${seg(projectId)}`,
				patch,
			).then((r) => r.project),
		remove: (projectId: string, confirmName: string) =>
			request<void>("DELETE", `/api/projects/${seg(projectId)}`, {
				confirmName,
			}),
		archiveUrl: (projectId: string) =>
			`/api/projects/${seg(projectId)}/archive`,
	},

	members: {
		list: (projectId: string) =>
			request<{ members: Member[] }>(
				"GET",
				`/api/projects/${seg(projectId)}/members`,
			).then((r) => r.members),
		update: (projectId: string, userId: string, role: Role) =>
			request<{ member: Member }>(
				"PATCH",
				`/api/projects/${seg(projectId)}/members/${seg(userId)}`,
				{ role },
			).then((r) => r.member),
		remove: (projectId: string, userId: string) =>
			request<void>(
				"DELETE",
				`/api/projects/${seg(projectId)}/members/${seg(userId)}`,
			),
	},

	invitations: {
		list: (projectId: string) =>
			request<{ invitations: Invitation[] }>(
				"GET",
				`/api/projects/${seg(projectId)}/invitations`,
			).then((r) => r.invitations),
		create: (projectId: string, input: CreateInvitationRequest) =>
			request<{ invitation: Invitation; url: string }>(
				"POST",
				`/api/projects/${seg(projectId)}/invitations`,
				input,
			),
		revoke: (projectId: string, invitationId: string) =>
			request<void>(
				"DELETE",
				`/api/projects/${seg(projectId)}/invitations/${seg(invitationId)}`,
			),
		lookup: (token: string) =>
			request<InvitationPreview>("GET", `/api/invitations/${seg(token)}`),
		accept: (token: string) =>
			request<{ projectId: string }>(
				"POST",
				`/api/invitations/${seg(token)}/accept`,
			),
	},

	boards: {
		list: (projectId: string) =>
			request<{ boards: Board[] }>(
				"GET",
				`/api/projects/${seg(projectId)}/boards`,
			).then((r) => r.boards),
		create: (projectId: string, name: string) =>
			request<{ board: Board }>(
				"POST",
				`/api/projects/${seg(projectId)}/boards`,
				{ name },
			).then((r) => r.board),
		update: (boardId: string, patch: UpdateBoardRequest) =>
			request<{ board: Board }>(
				"PATCH",
				`/api/boards/${seg(boardId)}`,
				patch,
			).then((r) => r.board),
		remove: (boardId: string) =>
			request<void>("DELETE", `/api/boards/${seg(boardId)}`),
	},

	characters: {
		list: (projectId: string) =>
			request<{ characters: Character[] }>(
				"GET",
				`/api/projects/${seg(projectId)}/characters`,
			).then((r) => r.characters),
		create: (projectId: string, input: CreateCharacterRequest) =>
			request<{ character: Character }>(
				"POST",
				`/api/projects/${seg(projectId)}/characters`,
				input,
			).then((r) => r.character),
		update: (characterId: string, patch: UpdateCharacterRequest) =>
			request<{ character: Character }>(
				"PATCH",
				`/api/characters/${seg(characterId)}`,
				patch,
			).then((r) => r.character),
		remove: (characterId: string) =>
			request<void>("DELETE", `/api/characters/${seg(characterId)}`),
	},

	files: {
		upload: (projectId: string, file: File) => {
			const form = new FormData();
			form.append("file", file);
			return request<{ file: UploadedFile }>(
				"POST",
				`/api/projects/${seg(projectId)}/files`,
				form,
			).then((r) => r.file);
		},
		url: (fileId: string) => `/api/files/${seg(fileId)}`,
	},
};
