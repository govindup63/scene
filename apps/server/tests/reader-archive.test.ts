import { unzipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { anchorFor, scriptElements } from "../src/reader/reading";
import { type ReaderEnv, setupReader, writeScript } from "./reader-helpers";

let r: ReaderEnv;

beforeEach(async () => {
	r = await setupReader();
	await writeScript(r.env, r.projectId, [
		["sceneHeading", "INT. KITCHEN - NIGHT"],
		["dialogue", "I know you sold the key. PLANTED-PROBLEM"],
	]);
});

afterEach(async () => {
	await r.env.close();
});

describe("the project archive", () => {
	it("includes the Reader's notes, with the line each is about", async () => {
		const doc = await r.env.scene.realtime.readDocument(
			`script.${r.projectId}`,
		);
		expect(scriptElements(doc)).toHaveLength(2);
		await r.editor.post(`/api/projects/${r.projectId}/reader/notes`, {
			scope: "scene",
			at: { anchor: anchorFor(doc, 1) },
		});
		const response = await r.owner.get(`/api/projects/${r.projectId}/archive`);
		const entries = unzipSync(new Uint8Array(await response.arrayBuffer()));
		const notes = JSON.parse(
			new TextDecoder().decode(entries["reader-notes.json"]),
		);
		expect(notes).toEqual([
			{
				id: expect.any(String),
				kind: "continuity",
				text: "This contradicts what came before.",
				quote: "I know you sold the key. PLANTED-PROBLEM",
				status: "open",
				askedBy: { id: r.editor.id, name: "Ravi" },
				createdAt: expect.any(String),
				sceneNumber: 1,
				detached: false,
			},
		]);
	});
});
