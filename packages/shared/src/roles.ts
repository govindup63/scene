export const ROLES = ["viewer", "editor", "owner"] as const;
export type Role = (typeof ROLES)[number];

export type Action =
	| "read"
	| "export"
	| "edit"
	| "rename-project"
	| "manage-members"
	| "download-archive"
	| "delete-project";

const minimumRole: Record<Action, Role> = {
	read: "viewer",
	export: "viewer",
	edit: "editor",
	"rename-project": "editor",
	"manage-members": "owner",
	"download-archive": "owner",
	"delete-project": "owner",
};

export function atLeast(role: Role, min: Role): boolean {
	return ROLES.indexOf(role) >= ROLES.indexOf(min);
}

export function can(role: Role, action: Action): boolean {
	return atLeast(role, minimumRole[action]);
}
