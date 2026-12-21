import { randomUUID } from "node:crypto";
import {
	type AdminReaderSettings,
	atLeast,
	type ProjectReaderState,
	type ReaderConnectionTest,
	type ReaderInstanceState,
	type ReaderKind,
	type ReaderUsage,
	type ReaderUsageMonth,
	type Role,
	type UpdateReaderSettingsRequest,
} from "@scene/shared";
import { desc, eq, gte, sql } from "drizzle-orm";
import type { Config } from "../config";
import type { Db } from "../db/client";
import { projects, readerSettings, readerUsage, user } from "../db/schema";
import { ApiError, invalid } from "../errors";
import { decryptKey, encryptKey } from "./crypto";
import { createOpenAiCompatibleModel } from "./model/openai-compatible";
import { createOpenRouterModel } from "./model/openrouter";
import { createScriptedModel } from "./model/scripted";
import {
	type ReaderFeature,
	type ReaderModel,
	ReaderModelError,
} from "./model/types";

type Row = typeof readerSettings.$inferSelect;

export async function getRow(db: Db): Promise<Row> {
	await db.insert(readerSettings).values({ id: 1 }).onConflictDoNothing();
	const [row] = await db
		.select()
		.from(readerSettings)
		.where(eq(readerSettings.id, 1));
	if (!row) throw new Error("reader settings row is missing");
	return row;
}

function kindOf(row: Row, config: Config): ReaderKind | null {
	if (row.kind === "openrouter" || row.kind === "openai_compatible") {
		return row.kind;
	}
	if (row.kind === "scripted" && config.readerScripted) return "scripted";
	return null;
}

// The saved key, or null when there is none. Undefined when one is saved but cannot be decrypted:
// AUTH_SECRET has changed since it was saved, and an admin has to enter it again.
function savedKey(row: Row, config: Config): string | null | undefined {
	if (!row.apiKeyEncrypted) return null;
	try {
		return decryptKey(config.authSecret, row.apiKeyEncrypted);
	} catch {
		return undefined;
	}
}

function keyUnreadable(row: Row, config: Config): boolean {
	return savedKey(row, config) === undefined;
}

export function isConnected(row: Row, config: Config): boolean {
	const kind = kindOf(row, config);
	if (!kind || !row.model) return false;
	if (keyUnreadable(row, config)) return false;
	if (kind === "openrouter") return Boolean(row.apiKeyEncrypted);
	if (kind === "openai_compatible") return Boolean(row.baseUrl);
	return true;
}

function hostOf(baseUrl: string | null): string {
	if (!baseUrl) return "";
	try {
		return new URL(baseUrl).hostname;
	} catch {
		return baseUrl;
	}
}

function providerLabel(row: Row, config: Config): string | null {
	switch (kindOf(row, config)) {
		case "openrouter":
			return "OpenRouter";
		case "openai_compatible":
			return hostOf(row.baseUrl);
		case "scripted":
			return "Scripted";
		default:
			return null;
	}
}

function destination(row: Row, config: Config): string | null {
	switch (kindOf(row, config)) {
		case "openrouter":
			return "OpenRouter, which passes it to the provider of the model you chose";
		case "openai_compatible":
			return `the model at ${hostOf(row.baseUrl)}`;
		case "scripted":
			return "the scripted stand-in model on this server";
		default:
			return null;
	}
}

// Null when no model is connected. The key is decrypted here and goes nowhere but the provider.
export function modelFor(
	row: Row,
	config: Config,
	modelId = row.model,
): ReaderModel | null {
	if (!isConnected(row, config) || !modelId) return null;
	const apiKey = savedKey(row, config) ?? null;
	switch (kindOf(row, config)) {
		case "openrouter":
			return createOpenRouterModel(apiKey ?? "", modelId);
		case "openai_compatible":
			return createOpenAiCompatibleModel(row.baseUrl ?? "", apiKey, modelId);
		case "scripted":
			return createScriptedModel(modelId);
		default:
			return null;
	}
}

export function toAdminSettings(row: Row, config: Config): AdminReaderSettings {
	return {
		kind: (row.kind as ReaderKind | null) ?? null,
		baseUrl: row.baseUrl,
		model: row.model,
		keyLast4: row.keyLast4,
		transcriptionModel: row.transcriptionModel,
		monthlyTokenLimit: row.monthlyTokenLimit,
		lastTest:
			row.lastTestAt && row.lastTestOk !== null
				? {
						at: row.lastTestAt.toISOString(),
						ok: row.lastTestOk,
						message: row.lastTestMessage ?? "",
					}
				: null,
		scriptedAllowed: config.readerScripted,
		keyUnreadable: keyUnreadable(row, config),
	};
}

async function acceptsImages(row: Row, config: Config): Promise<boolean> {
	return (await modelFor(row, config)?.acceptsImages()) ?? false;
}

export async function toInstanceState(
	row: Row,
	config: Config,
): Promise<ReaderInstanceState> {
	const connected = isConnected(row, config);
	return {
		connected,
		providerLabel: connected ? providerLabel(row, config) : null,
		model: connected ? row.model : null,
		transcription: connected && Boolean(row.transcriptionModel),
		images: await acceptsImages(row, config),
	};
}

export async function updateConnection(
	db: Db,
	config: Config,
	input: UpdateReaderSettingsRequest,
): Promise<Row> {
	const row = await getRow(db);
	if (input.kind === null) {
		await db
			.update(readerSettings)
			.set({
				kind: null,
				baseUrl: null,
				model: null,
				apiKeyEncrypted: null,
				keyLast4: null,
				transcriptionModel: null,
				lastTestAt: null,
				lastTestOk: null,
				lastTestMessage: null,
				...(input.monthlyTokenLimit !== undefined
					? { monthlyTokenLimit: input.monthlyTokenLimit }
					: {}),
			})
			.where(eq(readerSettings.id, 1));
		return getRow(db);
	}
	if (input.kind === "scripted" && !config.readerScripted) {
		throw invalid("The scripted model is only available in tests");
	}
	const kindChanged = row.kind !== input.kind;
	const keep = <T>(value: T | null) => (kindChanged ? null : value);

	let apiKeyEncrypted = keep(row.apiKeyEncrypted);
	let keyLast4 = keep(row.keyLast4);
	if (input.apiKey !== undefined) {
		apiKeyEncrypted = encryptKey(config.authSecret, input.apiKey);
		keyLast4 = input.apiKey.slice(-4);
	}
	const baseUrl =
		input.kind === "openai_compatible"
			? (input.baseUrl ?? keep(row.baseUrl))
			: null;
	if (input.kind === "openrouter" && !apiKeyEncrypted) {
		throw invalid("OpenRouter needs an API key");
	}
	if (input.kind === "openai_compatible" && !baseUrl) {
		throw invalid("Give the address of the model's server");
	}
	const model = input.model ?? keep(row.model);
	const transcriptionModel =
		input.transcriptionModel !== undefined
			? input.transcriptionModel
			: keep(row.transcriptionModel);
	const connectionChanged =
		kindChanged ||
		input.apiKey !== undefined ||
		baseUrl !== row.baseUrl ||
		model !== row.model;

	await db
		.update(readerSettings)
		.set({
			kind: input.kind,
			baseUrl,
			model,
			apiKeyEncrypted,
			keyLast4,
			transcriptionModel,
			...(input.monthlyTokenLimit !== undefined
				? { monthlyTokenLimit: input.monthlyTokenLimit }
				: {}),
			...(connectionChanged
				? { lastTestAt: null, lastTestOk: null, lastTestMessage: null }
				: {}),
		})
		.where(eq(readerSettings.id, 1));
	return getRow(db);
}

export const KEY_UNREADABLE =
	"The saved key can no longer be read, because the instance secret (AUTH_SECRET) has changed. Enter the key again and save.";

export async function recordUsage(
	db: Db,
	entry: {
		projectId: string | null;
		userId: string;
		feature: ReaderFeature;
		model: string;
		usage: ReaderUsage;
	},
): Promise<void> {
	// The model has already answered and been paid for, so a failed write must not cost the writer
	// the answer. The log line carries everything an admin needs to see what the limit missed.
	try {
		await db.insert(readerUsage).values({
			id: randomUUID(),
			projectId: entry.projectId,
			userId: entry.userId,
			feature: entry.feature,
			model: entry.model,
			inputTokens: entry.usage.inputTokens,
			outputTokens: entry.usage.outputTokens,
		});
	} catch (error) {
		console.error(
			`Reader usage was not recorded, so this month's total is short: project ${entry.projectId ?? "none"}, user ${entry.userId}, ${entry.feature} with ${entry.model}, ${entry.usage.inputTokens} input and ${entry.usage.outputTokens} output tokens.`,
			error instanceof Error ? `${error.name}: ${error.message}` : error,
		);
	}
}

function monthStart(now = new Date()): Date {
	return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export async function assertWithinLimit(db: Db, row: Row): Promise<void> {
	if (row.monthlyTokenLimit === null) return;
	const [total] = await db
		.select({
			tokens: sql<string>`coalesce(sum(${readerUsage.inputTokens} + ${readerUsage.outputTokens}), 0)`,
		})
		.from(readerUsage)
		.where(gte(readerUsage.createdAt, monthStart()));
	if (Number(total?.tokens ?? 0) >= row.monthlyTokenLimit) {
		throw new ApiError(
			"reader_limit",
			"This instance has reached its limit for the month.",
		);
	}
}

export async function usageByMonth(db: Db): Promise<ReaderUsageMonth[]> {
	const month = sql<string>`to_char(${readerUsage.createdAt} at time zone 'UTC', 'YYYY-MM')`;
	const rows = await db
		.select({
			month,
			inputTokens: sql<string>`sum(${readerUsage.inputTokens})`,
			outputTokens: sql<string>`sum(${readerUsage.outputTokens})`,
			requests: sql<string>`count(*)`,
		})
		.from(readerUsage)
		.groupBy(month)
		.orderBy(desc(month));
	return rows.map((row) => ({
		month: row.month,
		inputTokens: Number(row.inputTokens),
		outputTokens: Number(row.outputTokens),
		requests: Number(row.requests),
	}));
}

export async function testConnection(
	db: Db,
	config: Config,
	userId: string,
): Promise<ReaderConnectionTest> {
	const row = await getRow(db);
	const model = modelFor(row, config);
	let result: ReaderConnectionTest;
	if (keyUnreadable(row, config)) {
		result = { ok: false, message: KEY_UNREADABLE };
	} else if (!model) {
		result = { ok: false, message: "Choose a provider and a model first." };
	} else {
		try {
			const stream = model.streamText({
				feature: "test",
				system: "This is a connection test. Reply with the single word OK.",
				messages: [{ role: "user", content: "Are you there?" }],
				signal: AbortSignal.timeout(30000),
			});
			let next = await stream.next();
			while (!next.done) next = await stream.next();
			await recordUsage(db, {
				projectId: null,
				userId,
				feature: "test",
				model: model.modelId,
				usage: next.value,
			});
			result = { ok: true, message: `Connected. ${model.modelId} answered.` };
		} catch (error) {
			result = {
				ok: false,
				message:
					error instanceof ReaderModelError
						? error.message
						: new ReaderModelError("unavailable").message,
			};
		}
	}
	await db
		.update(readerSettings)
		.set({
			lastTestAt: new Date(),
			lastTestOk: result.ok,
			lastTestMessage: result.message,
		})
		.where(eq(readerSettings.id, 1));
	return result;
}

export async function projectState(
	db: Db,
	config: Config,
	projectId: string,
	role: Role,
): Promise<ProjectReaderState> {
	const row = await getRow(db);
	const [project] = await db
		.select({
			enabled: projects.readerEnabled,
			enabledByName: user.name,
		})
		.from(projects)
		.leftJoin(user, eq(user.id, projects.readerEnabledBy))
		.where(eq(projects.id, projectId));
	const connected = isConnected(row, config);
	const enabled = Boolean(project?.enabled);
	return {
		connected,
		enabled,
		canUse: connected && enabled && atLeast(role, "editor"),
		providerLabel: connected ? providerLabel(row, config) : null,
		model: connected ? row.model : null,
		destination: connected ? destination(row, config) : null,
		transcription: connected && Boolean(row.transcriptionModel),
		images: await acceptsImages(row, config),
		enabledBy:
			enabled && project?.enabledByName
				? { name: project.enabledByName }
				: null,
	};
}

export async function setProjectEnabled(
	db: Db,
	config: Config,
	projectId: string,
	userId: string,
	enabled: boolean,
): Promise<void> {
	if (enabled && !isConnected(await getRow(db), config)) {
		throw new ApiError("reader_not_connected", "No model is connected");
	}
	await db
		.update(projects)
		.set({
			readerEnabled: enabled,
			readerEnabledBy: enabled ? userId : null,
			readerEnabledAt: enabled ? new Date() : null,
		})
		.where(eq(projects.id, projectId));
}

export async function isProjectEnabled(
	db: Db,
	projectId: string,
): Promise<boolean> {
	const [row] = await db
		.select({ enabled: projects.readerEnabled })
		.from(projects)
		.where(eq(projects.id, projectId));
	return Boolean(row?.enabled);
}

// Everything a Reader request needs before it may send anything: a model, the project's switch
// on, and the instance under its limit. Throws the contract's errors otherwise.
export async function readyModel(
	db: Db,
	config: Config,
	projectId: string,
): Promise<{ model: ReaderModel; row: Row }> {
	const row = await getRow(db);
	const model = modelFor(row, config);
	if (!model) {
		throw new ApiError("reader_not_connected", "No model is connected");
	}
	if (!(await isProjectEnabled(db, projectId))) {
		throw new ApiError("reader_off", "The Reader is off for this project");
	}
	await assertWithinLimit(db, row);
	return { model, row };
}
