import {
	bigint,
	boolean,
	customType,
	index,
	integer,
	pgTable,
	primaryKey,
	text,
	timestamp,
	uniqueIndex,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({
	dataType() {
		return "bytea";
	},
});

const createdAt = () =>
	timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
	timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

// Better Auth tables. Field keys follow Better Auth's model; columns are snake_case.

export const user = pgTable("user", {
	id: text("id").primaryKey(),
	name: text("name").notNull(),
	email: text("email").notNull().unique(),
	emailVerified: boolean("email_verified").notNull().default(false),
	image: text("image"),
	createdAt: createdAt(),
	updatedAt: updatedAt(),
	role: text("role"),
	banned: boolean("banned").default(false),
	banReason: text("ban_reason"),
	banExpires: timestamp("ban_expires", { withTimezone: true }),
});

export const session = pgTable(
	"session",
	{
		id: text("id").primaryKey(),
		expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
		token: text("token").notNull().unique(),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
		ipAddress: text("ip_address"),
		userAgent: text("user_agent"),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		impersonatedBy: text("impersonated_by"),
	},
	(t) => [index("session_user_id_idx").on(t.userId)],
);

export const account = pgTable(
	"account",
	{
		id: text("id").primaryKey(),
		accountId: text("account_id").notNull(),
		providerId: text("provider_id").notNull(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		accessToken: text("access_token"),
		refreshToken: text("refresh_token"),
		idToken: text("id_token"),
		accessTokenExpiresAt: timestamp("access_token_expires_at", {
			withTimezone: true,
		}),
		refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
			withTimezone: true,
		}),
		scope: text("scope"),
		password: text("password"),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(t) => [index("account_user_id_idx").on(t.userId)],
);

export const verification = pgTable(
	"verification",
	{
		id: text("id").primaryKey(),
		identifier: text("identifier").notNull(),
		value: text("value").notNull(),
		expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(t) => [index("verification_identifier_idx").on(t.identifier)],
);

// Scene tables

export const instanceSettings = pgTable("instance_settings", {
	id: integer("id").primaryKey(),
	signupMode: text("signup_mode").notNull().default("open"),
	maxUploadBytes: bigint("max_upload_bytes", { mode: "number" })
		.notNull()
		.default(52428800),
});

export const projects = pgTable("projects", {
	id: text("id").primaryKey(),
	name: text("name").notNull(),
	format: text("format").notNull(),
	createdBy: text("created_by").references(() => user.id, {
		onDelete: "set null",
	}),
	createdAt: createdAt(),
	updatedAt: updatedAt(),
	readerEnabled: boolean("reader_enabled").notNull().default(false),
	readerEnabledBy: text("reader_enabled_by").references(() => user.id, {
		onDelete: "set null",
	}),
	readerEnabledAt: timestamp("reader_enabled_at", { withTimezone: true }),
});

export const memberships = pgTable(
	"memberships",
	{
		projectId: text("project_id")
			.notNull()
			.references(() => projects.id, { onDelete: "cascade" }),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		role: text("role").notNull(),
		createdAt: createdAt(),
	},
	(t) => [
		primaryKey({ columns: [t.projectId, t.userId] }),
		index("memberships_user_id_idx").on(t.userId),
	],
);

export const invitations = pgTable(
	"invitations",
	{
		id: text("id").primaryKey(),
		projectId: text("project_id")
			.notNull()
			.references(() => projects.id, { onDelete: "cascade" }),
		tokenHash: text("token_hash").notNull().unique(),
		email: text("email"),
		role: text("role").notNull(),
		invitedBy: text("invited_by").references(() => user.id, {
			onDelete: "set null",
		}),
		expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
		acceptedAt: timestamp("accepted_at", { withTimezone: true }),
		acceptedBy: text("accepted_by").references(() => user.id, {
			onDelete: "set null",
		}),
	},
	(t) => [index("invitations_project_id_idx").on(t.projectId)],
);

export const passwordResetLinks = pgTable("password_reset_links", {
	id: text("id").primaryKey(),
	userId: text("user_id")
		.notNull()
		.references(() => user.id, { onDelete: "cascade" }),
	tokenHash: text("token_hash").notNull().unique(),
	expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
	usedAt: timestamp("used_at", { withTimezone: true }),
});

export const boards = pgTable(
	"boards",
	{
		id: text("id").primaryKey(),
		projectId: text("project_id")
			.notNull()
			.references(() => projects.id, { onDelete: "cascade" }),
		name: text("name").notNull(),
		position: integer("position").notNull(),
		createdAt: createdAt(),
	},
	(t) => [index("boards_project_id_idx").on(t.projectId)],
);

export const characters = pgTable(
	"characters",
	{
		id: text("id").primaryKey(),
		projectId: text("project_id")
			.notNull()
			.references(() => projects.id, { onDelete: "cascade" }),
		boardId: text("board_id").references(() => boards.id, {
			onDelete: "set null",
		}),
		name: text("name").notNull(),
		nameKey: text("name_key").notNull(),
		createdAt: createdAt(),
	},
	(t) => [
		uniqueIndex("characters_project_name_key_idx").on(t.projectId, t.nameKey),
	],
);

export const files = pgTable(
	"files",
	{
		id: text("id").primaryKey(),
		projectId: text("project_id")
			.notNull()
			.references(() => projects.id, { onDelete: "cascade" }),
		name: text("name").notNull(),
		mime: text("mime").notNull(),
		size: bigint("size", { mode: "number" }).notNull(),
		storageKey: text("storage_key").notNull(),
		uploadedBy: text("uploaded_by").references(() => user.id, {
			onDelete: "set null",
		}),
		createdAt: createdAt(),
	},
	(t) => [index("files_project_id_idx").on(t.projectId)],
);

export const ydocs = pgTable(
	"ydocs",
	{
		name: text("name").primaryKey(),
		projectId: text("project_id")
			.notNull()
			.references(() => projects.id, { onDelete: "cascade" }),
		data: bytea("data").notNull(),
		updatedAt: updatedAt(),
	},
	(t) => [index("ydocs_project_id_idx").on(t.projectId)],
);

// One row, id 1. The key is AES-256-GCM encrypted with a key derived from the instance secret.
export const readerSettings = pgTable("reader_settings", {
	id: integer("id").primaryKey(),
	kind: text("kind"),
	baseUrl: text("base_url"),
	model: text("model"),
	apiKeyEncrypted: text("api_key_encrypted"),
	keyLast4: text("key_last4"),
	transcriptionModel: text("transcription_model"),
	monthlyTokenLimit: bigint("monthly_token_limit", { mode: "number" }),
	lastTestAt: timestamp("last_test_at", { withTimezone: true }),
	lastTestOk: boolean("last_test_ok"),
	lastTestMessage: text("last_test_message"),
});

export const readerUsage = pgTable(
	"reader_usage",
	{
		id: text("id").primaryKey(),
		// Kept when the project is deleted so the month's total still counts against the limit.
		projectId: text("project_id").references(() => projects.id, {
			onDelete: "set null",
		}),
		userId: text("user_id").references(() => user.id, {
			onDelete: "set null",
		}),
		feature: text("feature").notNull(),
		model: text("model").notNull(),
		inputTokens: integer("input_tokens").notNull(),
		outputTokens: integer("output_tokens").notNull(),
		createdAt: createdAt(),
	},
	(t) => [index("reader_usage_created_at_idx").on(t.createdAt)],
);
