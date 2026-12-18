export const queryKeys = {
	instance: ["instance"] as const,
	me: ["me"] as const,
	projects: ["projects"] as const,
	project: (projectId: string) => ["project", projectId] as const,
	members: (projectId: string) => ["project", projectId, "members"] as const,
	invitations: (projectId: string) =>
		["project", projectId, "invitations"] as const,
	boards: (projectId: string) => ["project", projectId, "boards"] as const,
	characters: (projectId: string) =>
		["project", projectId, "characters"] as const,
	invitation: (token: string) => ["invitation", token] as const,
	passwordReset: (token: string) => ["password-reset", token] as const,
	adminSettings: ["admin", "settings"] as const,
	adminUsers: ["admin", "users"] as const,
};
