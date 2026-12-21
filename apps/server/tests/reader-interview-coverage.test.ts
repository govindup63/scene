import { type ReaderEvent, readerEvent } from "@scene/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { scriptedLog } from "../src/reader/model/scripted";
import {
	events,
	type Line,
	type ReaderEnv,
	readScriptText,
	SAMPLE,
	setupReader,
	textOf,
	writeBoardItems,
	writeScript,
} from "./reader-helpers";

let r: ReaderEnv;
let meera: string;
let dev: string;

beforeEach(async () => {
	r = await setupReader();
	await writeScript(r.env, r.projectId);
	const create = async (name: string) => {
		const response = await r.owner.post(
			`/api/projects/${r.projectId}/characters`,
			{
				name,
				boardId: r.deskId,
			},
		);
		return ((await response.json()) as { character: { id: string } }).character
			.id;
	};
	meera = await create("Meera");
	dev = await create("Dev");
	await writeBoardItems(r.env, r.deskId, [
		{ id: "f1", type: "character", characterRef: meera },
		{
			id: "n1",
			type: "text",
			text: "Meera grew up by the sea.",
			characterId: meera,
		},
		{
			id: "n2",
			type: "text",
			text: "She keeps her promises.",
			characterId: meera,
		},
		{ id: "n3", type: "text", text: "Not about Meera.", characterId: null },
	]);
});

afterEach(async () => {
	await r.env.close();
});

function interview(characterId: string, content = "What do you want?") {
	return r.editor.post(`/api/projects/${r.projectId}/reader/interview`, {
		characterId,
		messages: [{ role: "user", content }],
	});
}

describe("interviews", () => {
	it("says what it is built from, then answers in character", async () => {
		const list = await events(await interview(meera));
		for (const event of list)
			expect(readerEvent.safeParse(event).success).toBe(true);
		expect(list[0]).toEqual({ type: "built", notes: 2, lines: 2 });
		expect(list.at(-1)?.type).toBe("done");
		expect(textOf(list)).toBe(
			"I am Meera. My notes say: Note in Meera's frame: Meera grew up by the sea.",
		);
		const system = scriptedLog[0]?.system ?? "";
		expect(system).toContain("You are speaking as Meera.");
		expect(system).toContain("Where did you put the key?");
		expect(system).toContain("You took it after all.");
		expect(system).not.toContain("Nowhere you would look.");
		expect(system).not.toContain("Not about Meera.");
	});

	it("offers an unsettled answer as a possibility", async () => {
		const list = await events(
			await interview(meera, "Do you love him? UNSETTLED"),
		);
		expect(textOf(list)).toContain("Perhaps. The script does not settle this.");
	});

	it("refuses when there is nothing to build from", async () => {
		const list = await events(await interview(dev));
		expect(list).toEqual([
			{
				type: "error",
				code: "reader_nothing_to_read",
				message:
					"There is nothing to build Dev from yet: no notes in their frame and no lines.",
			},
		]);
		expect(scriptedLog).toHaveLength(0);
	});

	it("does not interview a character from another project", async () => {
		const other = await r.owner.post("/api/projects", {
			name: "Other",
			format: "film",
		});
		const { project } = (await other.json()) as { project: { id: string } };
		const response = await r.owner.post(
			`/api/projects/${project.id}/characters`,
			{
				name: "Stranger",
				boardId: null,
			},
		);
		const { character } = (await response.json()) as {
			character: { id: string };
		};
		expect((await interview(character.id)).status).toBe(404);
	});
});

describe("coverage", () => {
	const LONG: Line[] = [];
	for (let n = 1; n <= 12; n++) {
		LONG.push(["sceneHeading", `INT. ROOM ${n} - NIGHT`]);
		LONG.push(["action", `Room ${n}. `.repeat(20)]);
		LONG.push(["character", "MEERA"]);
		LONG.push(["dialogue", `Line ${n}.`]);
	}

	it("writes five sections with references, reading only the script", async () => {
		await writeScript(r.env, r.projectId, LONG);
		const before = await readScriptText(r.env, r.projectId);
		const list = await events(
			await r.editor.post(`/api/projects/${r.projectId}/reader/coverage`, {}),
		);
		for (const event of list)
			expect(readerEvent.safeParse(event).success).toBe(true);
		expect(list[0]).toMatchObject({
			type: "read",
			boards: 0,
			scenes: 12,
			left_out: null,
		});
		expect(list.at(-1)?.type).toBe("done");
		const sections = list.flatMap((event: ReaderEvent) =>
			event.type === "section" ? [event.name] : [],
		);
		expect(sections).toEqual([
			"logline",
			"synopsis",
			"works",
			"needs_work",
			"questions",
		]);
		const firstSection = list.findIndex((event) => event.type === "section");
		const logline = list.slice(
			firstSection + 1,
			list.findIndex((e, i) => i > firstSection && e.type === "section"),
		);
		const shape = logline
			.map((event) => event.type)
			.filter((type, n, all) => type !== all[n - 1]);
		expect(shape).toEqual(["text", "ref", "text"]);
		expect(textOf(logline)).toBe("A story that opens in .");
		expect(textOf(list)).not.toContain("##");
		expect(scriptedLog[0]?.system).not.toContain("Meera grew up by the sea.");
		expect(await readScriptText(r.env, r.projectId)).toBe(before);
	});

	it("refuses a script under a page", async () => {
		const list = await events(
			await r.editor.post(`/api/projects/${r.projectId}/reader/coverage`, {}),
		);
		expect(list).toEqual([
			{
				type: "error",
				code: "reader_nothing_to_read",
				message:
					"The script is under a page long, so there is not enough to cover yet.",
			},
		]);
		expect(scriptedLog).toHaveLength(0);
		expect(SAMPLE.length).toBeLessThan(55);
	});
});
