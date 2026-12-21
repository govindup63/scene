import {
	type ReaderEvent,
	readerEvent,
	scriptDocName,
	scriptElement,
} from "@scene/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { scriptedLog } from "../src/reader/model/scripted";
import { anchorFor } from "../src/reader/reading";
import {
	events,
	type ReaderEnv,
	readScriptText,
	setupReader,
	writeBoardItems,
	writeScript,
} from "./reader-helpers";

let r: ReaderEnv;

beforeEach(async () => {
	r = await setupReader();
	await writeScript(r.env, r.projectId);
	const characters = await r.owner.post(
		`/api/projects/${r.projectId}/characters`,
		{
			name: "Meera",
			boardId: r.deskId,
		},
	);
	const { character } = (await characters.json()) as {
		character: { id: string };
	};
	await writeBoardItems(r.env, r.deskId, [
		{ id: "f1", type: "character", characterRef: character.id },
		{
			id: "n1",
			type: "text",
			text: "Meera never says sorry.",
			characterId: character.id,
		},
	]);
});

afterEach(async () => {
	await r.env.close();
});

async function anchorAt(index: number, offset?: number) {
	const doc = await r.env.scene.realtime.readDocument(
		scriptDocName(r.projectId),
	);
	if (offset === undefined) return { anchor: anchorFor(doc, index) };
	const text = (doc.getXmlFragment("content").get(index) as Y.XmlElement).get(
		0,
	) as Y.XmlText;
	return {
		anchor: Y.relativePositionToJSON(
			Y.createRelativePositionFromTypeIndex(text, offset),
		),
	};
}

function suggest(body: unknown) {
	return r.editor.post(`/api/projects/${r.projectId}/reader/suggest`, body);
}

function suggestions(list: ReaderEvent[]) {
	return list.flatMap((event) => (event.type === "suggestion" ? [event] : []));
}

describe("suggestions", () => {
	it("gives three alternatives as script elements, and leaves the script alone", async () => {
		const before = await readScriptText(r.env, r.projectId);
		const list = await events(
			await suggest({
				mode: "alternatives",
				from: await anchorAt(10, 0),
				to: await anchorAt(10, 8),
			}),
		);
		for (const event of list)
			expect(readerEvent.safeParse(event).success).toBe(true);
		expect(list[0]?.type).toBe("read");
		expect(list.at(-1)?.type).toBe("done");
		const found = suggestions(list);
		expect(found.map((event) => event.index)).toEqual([0, 1, 2]);
		for (const event of found) {
			for (const element of event.elements) {
				expect(scriptElement.safeParse(element).success).toBe(true);
			}
		}
		expect(found[0]?.elements).toEqual([
			{ type: "dialogue", content: [{ text: "Other way 1." }] },
		]);
		const task = scriptedLog[0]?.messages.at(-1)?.content ?? "";
		expect(task).toContain("Mode: alternatives");
		expect(task).toContain("The selected words within it: You took");
		expect(task).toContain("Dialogue (MEERA, scene 2): You took it after all.");
		// The character's notes reach the model with the passage.
		expect(scriptedLog[0]?.system).toContain("Meera never says sorry.");
		expect(await readScriptText(r.env, r.projectId)).toBe(before);
	});

	it("follows an instruction", async () => {
		const list = await events(
			await suggest({
				mode: "rewrite",
				instruction: "shorter",
				from: await anchorAt(3),
				to: await anchorAt(3),
			}),
		);
		expect(suggestions(list).map((event) => event.elements)).toEqual([
			[{ type: "dialogue", content: [{ text: "Rewritten: shorter" }] }],
		]);
	});

	it("continues from the cursor with new elements in the script's format", async () => {
		const list = await events(
			await suggest({
				mode: "continue",
				from: await anchorAt(12),
				to: await anchorAt(12),
			}),
		);
		const [only] = suggestions(list);
		expect(only?.elements.map((element) => element.type)).toEqual([
			"action",
			"character",
			"dialogue",
		]);
	});

	it("refuses a position that no longer exists", async () => {
		const response = await suggest({
			mode: "alternatives",
			from: { anchor: { item: { client: 999, clock: 9 }, assoc: 0 } },
			to: { anchor: { item: { client: 999, clock: 9 }, assoc: 0 } },
		});
		expect(response.status).toBe(400);
	});

	it("ends with an error when the model declines", async () => {
		await writeScript(r.env, r.projectId, [["dialogue", "READER-DECLINE"]]);
		const list = await events(
			await suggest({
				mode: "alternatives",
				from: await anchorAt(0),
				to: await anchorAt(0),
			}),
		);
		expect(list.at(-1)).toMatchObject({
			type: "error",
			code: "reader_declined",
		});
		expect(suggestions(list)).toEqual([]);
	});
});
