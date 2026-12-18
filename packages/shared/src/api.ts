import { z } from "zod";
import { ROLES } from "./roles";

// Errors

export const ERROR_CODES = [
	"invalid_request",
	"unauthenticated",
	"forbidden",
	"not_found",
	"conflict",
	"file_too_large",
	"storage_full",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export const errorResponse = z.object({
	error: z.object({ code: z.string(), message: z.string() }),
	maxBytes: z.number().optional(),
});
export type ErrorResponse = z.infer<typeof errorResponse>;

// Shared fields

export const PROJECT_FORMATS = ["film", "tv", "stage", "audio"] as const;
export const projectFormat = z.enum(PROJECT_FORMATS);
export type ProjectFormat = z.infer<typeof projectFormat>;

export const role = z.enum(ROLES);
export const invitationRole = z.enum(["editor", "viewer"]);
export type InvitationRole = z.infer<typeof invitationRole>;

export const SIGNUP_MODES = ["open", "invite_only"] as const;
export const signupMode = z.enum(SIGNUP_MODES);
export type SignupMode = z.infer<typeof signupMode>;

const isoDate = z.string();
const projectName = z.string().trim().min(1).max(200);
const boardName = z.string().trim().min(1).max(200);
const characterName = z.string().trim().min(1).max(100);
const password = z.string().min(8).max(128);

export function characterNameKey(name: string): string {
	return name.trim().replace(/\s+/g, " ").toUpperCase();
}

// Instance and admin

export const instanceInfo = z.object({
	signupMode,
	hasUsers: z.boolean(),
	maxUploadBytes: z.number(),
});
export type InstanceInfo = z.infer<typeof instanceInfo>;

export const meResponse = z.object({
	user: z.object({
		id: z.string(),
		name: z.string(),
		email: z.string(),
		isAdmin: z.boolean(),
	}),
});
export type MeResponse = z.infer<typeof meResponse>;

export const adminSettings = z.object({
	signupMode,
	maxUploadBytes: z.number(),
});
export type AdminSettings = z.infer<typeof adminSettings>;

export const updateSettingsRequest = z.object({
	signupMode: signupMode.optional(),
	maxUploadBytes: z.number().int().positive().optional(),
});
export type UpdateSettingsRequest = z.infer<typeof updateSettingsRequest>;

export const adminUser = z.object({
	id: z.string(),
	name: z.string(),
	email: z.string(),
	isAdmin: z.boolean(),
	disabled: z.boolean(),
	createdAt: isoDate,
});
export type AdminUser = z.infer<typeof adminUser>;

export const adminUsersResponse = z.object({ users: z.array(adminUser) });
export type AdminUsersResponse = z.infer<typeof adminUsersResponse>;

export const updateUserRequest = z.object({
	disabled: z.boolean().optional(),
	isAdmin: z.boolean().optional(),
});
export type UpdateUserRequest = z.infer<typeof updateUserRequest>;

export const resetLinkResponse = z.object({
	url: z.string(),
	expiresAt: isoDate,
});
export type ResetLinkResponse = z.infer<typeof resetLinkResponse>;

export const passwordResetInfo = z.object({ email: z.string() });
export type PasswordResetInfo = z.infer<typeof passwordResetInfo>;

export const passwordResetRequest = z.object({ newPassword: password });
export type PasswordResetRequest = z.infer<typeof passwordResetRequest>;

// Projects

export const project = z.object({
	id: z.string(),
	name: z.string(),
	format: projectFormat,
	createdAt: isoDate,
	updatedAt: isoDate,
});
export type Project = z.infer<typeof project>;

export const projectSummary = z.object({
	id: z.string(),
	name: z.string(),
	format: projectFormat,
	role,
	updatedAt: isoDate,
});
export type ProjectSummary = z.infer<typeof projectSummary>;

export const projectsResponse = z.object({ projects: z.array(projectSummary) });
export type ProjectsResponse = z.infer<typeof projectsResponse>;

export const createProjectRequest = z.object({
	name: projectName,
	format: projectFormat,
});
export type CreateProjectRequest = z.infer<typeof createProjectRequest>;

export const createProjectResponse = z.object({ project });
export type CreateProjectResponse = z.infer<typeof createProjectResponse>;

export const projectResponse = z.object({ project, role });
export type ProjectResponse = z.infer<typeof projectResponse>;

export const updateProjectRequest = z.object({
	name: projectName.optional(),
	format: projectFormat.optional(),
});
export type UpdateProjectRequest = z.infer<typeof updateProjectRequest>;

export const updateProjectResponse = z.object({ project });
export type UpdateProjectResponse = z.infer<typeof updateProjectResponse>;

export const deleteProjectRequest = z.object({ confirmName: z.string() });
export type DeleteProjectRequest = z.infer<typeof deleteProjectRequest>;

// Members and invitations

export const member = z.object({
	userId: z.string(),
	name: z.string(),
	email: z.string(),
	role,
});
export type Member = z.infer<typeof member>;

export const membersResponse = z.object({ members: z.array(member) });
export type MembersResponse = z.infer<typeof membersResponse>;

export const updateMemberRequest = z.object({ role });
export type UpdateMemberRequest = z.infer<typeof updateMemberRequest>;

export const memberResponse = z.object({ member });
export type MemberResponse = z.infer<typeof memberResponse>;

export const invitation = z.object({
	id: z.string(),
	email: z.string().nullable(),
	role: invitationRole,
	expiresAt: isoDate,
});
export type Invitation = z.infer<typeof invitation>;

export const invitationsResponse = z.object({
	invitations: z.array(invitation),
});
export type InvitationsResponse = z.infer<typeof invitationsResponse>;

export const createInvitationRequest = z.object({
	email: z.email().optional(),
	role: invitationRole,
});
export type CreateInvitationRequest = z.infer<typeof createInvitationRequest>;

export const createInvitationResponse = z.object({
	invitation,
	url: z.string(),
});
export type CreateInvitationResponse = z.infer<typeof createInvitationResponse>;

export const invitationInfo = z.object({
	projectName: z.string(),
	role: invitationRole,
	email: z.string().nullable(),
});
export type InvitationInfo = z.infer<typeof invitationInfo>;

export const acceptInvitationResponse = z.object({ projectId: z.string() });
export type AcceptInvitationResponse = z.infer<typeof acceptInvitationResponse>;

// Boards

export const board = z.object({
	id: z.string(),
	name: z.string(),
	position: z.number().int(),
});
export type Board = z.infer<typeof board>;

export const boardsResponse = z.object({ boards: z.array(board) });
export type BoardsResponse = z.infer<typeof boardsResponse>;

export const createBoardRequest = z.object({ name: boardName });
export type CreateBoardRequest = z.infer<typeof createBoardRequest>;

export const updateBoardRequest = z.object({
	name: boardName.optional(),
	position: z.number().int().min(0).optional(),
});
export type UpdateBoardRequest = z.infer<typeof updateBoardRequest>;

export const boardResponse = z.object({ board });
export type BoardResponse = z.infer<typeof boardResponse>;

// Characters

export const character = z.object({
	id: z.string(),
	name: z.string(),
	boardId: z.string().nullable(),
});
export type Character = z.infer<typeof character>;

export const charactersResponse = z.object({ characters: z.array(character) });
export type CharactersResponse = z.infer<typeof charactersResponse>;

export const createCharacterRequest = z.object({
	name: characterName,
	boardId: z.string().nullable(),
});
export type CreateCharacterRequest = z.infer<typeof createCharacterRequest>;

export const updateCharacterRequest = z.object({
	name: characterName.optional(),
	boardId: z.string().nullable().optional(),
});
export type UpdateCharacterRequest = z.infer<typeof updateCharacterRequest>;

export const characterResponse = z.object({ character });
export type CharacterResponse = z.infer<typeof characterResponse>;

// Files

export const fileInfo = z.object({
	id: z.string(),
	name: z.string(),
	mime: z.string(),
	size: z.number(),
	url: z.string(),
});
export type FileInfo = z.infer<typeof fileInfo>;

export const fileResponse = z.object({ file: fileInfo });
export type FileResponse = z.infer<typeof fileResponse>;
