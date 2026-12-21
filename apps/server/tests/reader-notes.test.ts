import {
	type NotesResponse,
	READER_NOTES_MAP,
	type ReaderAnchor,
	readerNote,
	scriptDocName,
} from "@scene/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { scriptedLog } from "../src/reader/model/scripted";
import { anchorFor, elementIndexAt } from "../src/reader/reading";
import { connect, json, startServer, waitFor } from "./helpers";
import {
	block,
	changeDoc,
	type Line,
	type ReaderEnv,
	readScriptText,
	setupReader,
	writeScript,
} from "./reader-helpers";

let r: ReaderEnv;

const SCRIPT: Line[] = [
	["sceneHeading", "INT. KITCHEN - NIGHT"],
	["action", "Meera opens the drawer. It is empty."],
	["character", "ARJUN"],
	["dialogue", "I would never say this. OUT-OF-VOICE"],
	["sceneHeading", "EXT. HARBOUR - DAY"],
	["character", "MEERA"],
	["dialogue", "I know you sold the key to Dev. PLANTED-PROBLEM"],
	["action", "Gulls. RAISE-UNKNOWN"],
	["sceneHeading", "INT. LIGHTHOUSE - NIGHT"],
	["action", "The lamp turns."],
];

beforeEach(async () => {
	r = await setupReader();
	await writeScript(r.env, r.projectId, SCRIPT);
});

afterEach(async () => {
	await r.env.close();
});

async function scriptDoc(): Promise<Y.Doc> {
	return r.env.scene.realtime.readDocument(scriptDocName(r.projectId));
}

async function notes() {
	const doc = await scriptDoc();
	const map = doc.getMap<Y.Map<unknown>>(READER_NOTES_MAP);
	return [...map.values()].map((note) => readerNote.parse(note.toJSON()));
}

async function at(index: number) {
	return { anchor: anchorFor(await scriptDoc(), index) };
}

function requestNotes(body: unknown) {
	return r.editor.post(`/api/projects/${r.projectId}/reader/notes`, body);
}

describe("reading a scene for notes", () => {
	it("writes notes for that scene only, anchored to their lines, into the script document", async () => {
		const before = await readScriptText(r.env, r.projectId);
		const response = await requestNotes({ scope: "scene", at: await at(5) });
		expect(response.status).toBe(200);
		const body = await json<NotesResponse>(response);
		expect(body.created).toBe(1);
		expect(body.read).toEqual({
			pages: 1,
			scenes: 3,
			boards: 0,
			images: 0,
			transcripts: 0,
			left_out: null,
		});
		const [note] = await notes();
		expect(note).toMatchObject({
			kind: "continuity",
			text: "This contradicts what came before.",
			quote: "I know you sold the key to Dev. PLANTED-PROBLEM",
			status: "open",
			askedBy: { id: r.editor.id, name: "Ravi" },
		});
		expect(
			elementIndexAt(await scriptDoc(), note?.anchor as ReaderAnchor),
		).toBe(6);
		expect(scriptedLog[0]?.messages.at(-1)?.content).toContain("e5 to e8");
		expect(await readScriptText(r.env, r.projectId)).toBe(before);
	});

	it("reads the whole script, and drops notes on labels that do not exist", async () => {
		const body = await json<NotesResponse>(
			await requestNotes({ scope: "script" }),
		);
		expect(body.created).toBe(2);
		expect((await notes()).map((note) => note.kind).sort()).toEqual([
			"character",
			"continuity",
		]);
	});

	it("needs to know where the writer is to read a scene", async () => {
		expect((await requestNotes({ scope: "scene" })).status).toBe(400);
	});

	it("reaches people who have the script open", async () => {
		const running = await startServer(r.env);
		const doc = new Y.Doc();
		const provider = connect(
			running,
			scriptDocName(r.projectId),
			r.owner.cookie,
			doc,
		);
		await waitFor(() => provider.isSynced);
		await requestNotes({ scope: "script" });
		await waitFor(() => doc.getMap(READER_NOTES_MAP).size === 2);
		provider.destroy();
		await running.stop();
	});

	it("does not duplicate notes when two requests overlap", async () => {
		const [a, b] = await Promise.all([
			requestNotes({ scope: "script" }),
			r.owner.post(`/api/projects/${r.projectId}/reader/notes`, {
				scope: "script",
			}),
		]);
		const created =
			(await json<NotesResponse>(a)).created +
			(await json<NotesResponse>(b)).created;
		expect(created).toBe(2);
		expect(await notes()).toHaveLength(2);
	});

	it("does not raise resolved or dismissed notes again for unchanged lines", async () => {
		await requestNotes({ scope: "script" });
		await changeDoc(r.env, scriptDocName(r.projectId), (doc) => {
			const map = doc.getMap<Y.Map<unknown>>(READER_NOTES_MAP);
			for (const note of map.values()) {
				note.set(
					"status",
					note.get("kind") === "continuity" ? "resolved" : "dismissed",
				);
			}
		});
		const again = await json<NotesResponse>(
			await requestNotes({ scope: "script" }),
		);
		expect(again.created).toBe(0);
		const prompt = scriptedLog.at(-1)?.messages.at(-1)?.content ?? "";
		expect(prompt).toContain("This contradicts what came before.");

		await changeDoc(r.env, scriptDocName(r.projectId), (doc) => {
			const line = doc.getXmlFragment("content").get(6) as Y.XmlElement;
			(line.get(0) as Y.XmlText).insert(0, "Listen. ");
		});
		const changed = await json<NotesResponse>(
			await requestNotes({ scope: "script" }),
		);
		expect(changed.created).toBe(1);
		expect(await notes()).toHaveLength(3);
	});

	it("fails plainly and writes nothing when the model fails", async () => {
		await writeScript(r.env, r.projectId, [
			...SCRIPT,
			["action", "READER-FAIL"],
		]);
		const response = await requestNotes({ scope: "script" });
		expect(response.status).toBe(502);
		expect(((await response.json()) as { error: unknown }).error).toEqual({
			code: "reader_unavailable",
			message:
				"The Reader could not reach the model. Your script is unaffected.",
		});
		expect(await notes()).toHaveLength(0);
	});
});

describe("anchors under editing (SC-007)", () => {
	it("keeps every note on its line after 200 random edits elsewhere", async () => {
		await requestNotes({ scope: "script" });
		const before = await notes();
		expect(before).toHaveLength(2);
		const quotes = new Set(before.map((note) => note.quote));
		let seed = 7;
		const random = (n: number) => {
			seed = (seed * 1103515245 + 12345) % 2147483648;
			return seed % n;
		};
		await changeDoc(r.env, scriptDocName(r.projectId), (doc) => {
			const fragment = doc.getXmlFragment("content");
			const noted = (element: Y.XmlElement) =>
				quotes.has((element.get(0) as Y.XmlText).toString());
			for (let edit = 0; edit < 200; edit++) {
				const kind = random(3);
				const index = random(fragment.length + 1);
				if (kind === 0 || fragment.length < 4) {
					fragment.insert(index, [block("action", `Inserted ${edit}.`)]);
					continue;
				}
				const target = fragment.get(
					Math.min(index, fragment.length - 1),
				) as Y.XmlElement;
				if (noted(target)) continue;
				if (kind === 1) {
					fragment.delete(fragment.toArray().indexOf(target), 1);
				} else {
					(target.get(0) as Y.XmlText).insert(0, `${edit} `);
				}
			}
		});
		const doc = await scriptDoc();
		const fragment = doc.getXmlFragment("content");
		for (const note of await notes()) {
			const index = elementIndexAt(doc, note.anchor) as number;
			const element = fragment.get(index) as Y.XmlElement;
			expect((element.get(0) as Y.XmlText).toString()).toBe(note.quote);
		}
	});
});

describe("how many notes are open", () => {
	it("is counted for every member, without the script open, so the Desk can say so", async () => {
		const path = `/api/projects/${r.projectId}/reader/notes`;
		expect(await json(await r.viewer.get(path))).toEqual({ open: 0 });
		await r.editor.post(path, { scope: "script" });
		const created = await notes();
		expect(created).toHaveLength(2);
		await changeDoc(r.env, scriptDocName(r.projectId), (doc) => {
			const first = doc
				.getMap<Y.Map<unknown>>(READER_NOTES_MAP)
				.get(created[0]?.id ?? "");
			first?.set("status", "dismissed");
		});
		for (const client of [r.viewer, r.editor, r.owner])
			expect(await json(await client.get(path))).toEqual({ open: 1 });
		expect((await r.stranger.get(path)).status).toBe(404);
		expect(scriptedLog.filter((call) => call.feature === "notes")).toHaveLength(
			1,
		);
	});
});
