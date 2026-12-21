import {
	askRequest,
	atLeast,
	describeRequest,
	interviewRequest,
	notesRequest,
	READER_NOTES_MAP,
	type ReaderModelsResponse,
	type ReaderNotesCount,
	scriptDocName,
	suggestRequest,
	transcribeRequest,
	updateProjectReaderRequest,
	updateReaderSettingsRequest,
} from "@scene/shared";
import { type Context, Hono } from "hono";
import * as Y from "yjs";
import type { AppDeps } from "../app";
import { requireRole, roleIn } from "../auth/require-role";
import { type AppEnv, requireAdmin, requireUser } from "../auth/session";
import { ApiError, parseBody } from "../errors";
import { prepareAsk } from "./ask";
import { prepareCoverage } from "./coverage";
import { describeImage, transcribeAudio } from "./desk";
import { prepareInterview } from "./interview";
import { ReaderModelError } from "./model/types";
import { readForNotes } from "./notes";
import type { ReaderRequest } from "./request";
import {
	getRow,
	isProjectEnabled,
	modelFor,
	projectState,
	readyModel,
	setProjectEnabled,
	testConnection,
	toAdminSettings,
	toInstanceState,
	updateConnection,
	usageByMonth,
} from "./settings";
import { eventStream, type Revoked, type Send } from "./stream";
import { prepareSuggest } from "./suggest";

export function readerRoutes(deps: AppDeps) {
	const { db, auth, config, realtime } = deps;
	const routes = new Hono<AppEnv>();
	const signedIn = requireUser(auth);
	const admin = [signedIn, requireAdmin] as const;
	const editor = [signedIn, requireRole(db, "editor")] as const;

	routes.get("/reader", signedIn, async (c) =>
		c.json(await toInstanceState(await getRow(db), config)),
	);

	routes.get("/admin/reader", ...admin, async (c) =>
		c.json(toAdminSettings(await getRow(db), config)),
	);

	routes.put("/admin/reader", ...admin, async (c) => {
		const input = await parseBody(c, updateReaderSettingsRequest);
		return c.json(
			toAdminSettings(await updateConnection(db, config, input), config),
		);
	});

	routes.post("/admin/reader/test", ...admin, async (c) =>
		c.json(await testConnection(db, config, c.get("user").id)),
	);

	routes.get("/admin/reader/models", ...admin, async (c) => {
		const row = await getRow(db);
		// The list is needed to choose a model, so it works before one is chosen.
		const model = modelFor({ ...row, model: row.model ?? "none" }, config);
		if (!model)
			throw new ApiError("reader_not_connected", "Choose a provider first");
		try {
			const body: ReaderModelsResponse = { models: await model.listModels() };
			return c.json(body);
		} catch {
			throw new ApiError(
				"reader_unavailable",
				"The Reader could not get the list of models from the provider.",
			);
		}
	});

	routes.get("/admin/reader/usage", ...admin, async (c) =>
		c.json({ months: await usageByMonth(db) }),
	);

	routes.get(
		"/projects/:id/reader",
		signedIn,
		requireRole(db, "viewer"),
		async (c) =>
			c.json(await projectState(db, config, c.get("projectId"), c.get("role"))),
	);

	routes.put(
		"/projects/:id/reader",
		signedIn,
		requireRole(db, "owner"),
		async (c) => {
			const input = await parseBody(c, updateProjectReaderRequest);
			const projectId = c.get("projectId");
			await setProjectEnabled(
				db,
				config,
				projectId,
				c.get("user").id,
				input.enabled,
			);
			realtime.broadcast(projectId, { type: "reader-changed" });
			return c.json(await projectState(db, config, projectId, c.get("role")));
		},
	);

	routes.get(
		"/projects/:id/reader/notes",
		signedIn,
		requireRole(db, "viewer"),
		async (c) => {
			const doc = await realtime.readDocument(
				scriptDocName(c.get("projectId")),
			);
			let open = 0;
			for (const note of doc.getMap<unknown>(READER_NOTES_MAP).values())
				if (note instanceof Y.Map && note.get("status") === "open") open++;
			const body: ReaderNotesCount = { open };
			return c.json(body);
		},
	);

	async function readerRequest(c: Context<AppEnv>): Promise<ReaderRequest> {
		const projectId = c.get("projectId");
		const { model, row } = await readyModel(db, config, projectId);
		const user = c.get("user");
		return {
			projectId,
			user: { id: user.id, name: user.name },
			model,
			transcriptionModel: row.transcriptionModel,
			usageEntry: { projectId, userId: user.id, model: model.modelId },
		};
	}

	// While an answer is being written, the writer must keep their access and the Reader must stay on.
	function watch(c: Context<AppEnv>) {
		const projectId = c.get("projectId");
		const userId = c.get("user").id;
		return async (): Promise<Revoked | null> => {
			const role = await roleIn(db, projectId, userId);
			if (!role || !atLeast(role, "editor")) {
				return {
					code: "forbidden",
					message: "You no longer have access to this project.",
				};
			}
			if (!(await isProjectEnabled(db, projectId))) {
				return {
					code: "reader_off",
					message: "The Reader was turned off for this project.",
				};
			}
			return null;
		};
	}

	function stream(
		c: Context<AppEnv>,
		run: (send: Send, signal: AbortSignal) => Promise<void>,
	) {
		return eventStream({ request: c.req.raw, watch: watch(c), run });
	}

	// Errors from the model in a request that is not streamed become the contract's error responses.
	async function plain<T>(work: Promise<T>): Promise<T> {
		try {
			return await work;
		} catch (error) {
			if (error instanceof ReaderModelError)
				throw new ApiError(error.code, error.message);
			throw error;
		}
	}

	routes.post("/projects/:id/reader/ask", ...editor, async (c) => {
		const request = await readerRequest(c);
		const input = await parseBody(c, askRequest);
		return stream(c, await prepareAsk(deps, request, input));
	});

	routes.post("/projects/:id/reader/suggest", ...editor, async (c) => {
		const request = await readerRequest(c);
		const input = await parseBody(c, suggestRequest);
		return stream(c, await prepareSuggest(deps, request, input));
	});

	routes.post("/projects/:id/reader/interview", ...editor, async (c) => {
		const request = await readerRequest(c);
		const input = await parseBody(c, interviewRequest);
		return stream(c, await prepareInterview(deps, request, input));
	});

	routes.post("/projects/:id/reader/coverage", ...editor, async (c) => {
		const request = await readerRequest(c);
		return stream(c, await prepareCoverage(deps, request));
	});

	routes.post("/projects/:id/reader/notes", ...editor, async (c) => {
		const request = await readerRequest(c);
		const input = await parseBody(c, notesRequest);
		return c.json(
			await plain(readForNotes(deps, request, input, c.req.raw.signal)),
		);
	});

	routes.post("/projects/:id/reader/describe", ...editor, async (c) => {
		const request = await readerRequest(c);
		const input = await parseBody(c, describeRequest);
		return c.json(
			await plain(describeImage(deps, request, input, c.req.raw.signal)),
		);
	});

	routes.post("/projects/:id/reader/transcribe", ...editor, async (c) => {
		const request = await readerRequest(c);
		const input = await parseBody(c, transcribeRequest);
		return c.json(
			await plain(transcribeAudio(deps, request, input, c.req.raw.signal)),
		);
	});

	return routes;
}
