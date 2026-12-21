import type { BoardsResponse, ReaderEvent } from "@scene/shared";
import { scriptDocName } from "@scene/shared";
import * as Y from "yjs";
import { scriptedLog } from "../src/reader/model/scripted";
import {
	addMember,
	type Client,
	createProject,
	json,
	setup,
	type TestEnv,
} from "./helpers";

export interface ReaderEnv {
	env: TestEnv;
	admin: Client;
	owner: Client;
	editor: Client;
	viewer: Client;
	stranger: Client;
	projectId: string;
	deskId: string;
}

// The first account is the instance admin. The admin is not a member of the project, so tests
// can tell admin rights from project rights.
export async function setupReader(
	options: { model?: string; connect?: boolean; enable?: boolean } = {},
): Promise<ReaderEnv> {
	const env = await setup({ config: { readerScripted: true } });
	const admin = await env.signUp("Admin");
	const owner = await env.signUp("Asha");
	const editor = await env.signUp("Ravi");
	const viewer = await env.signUp("Vera");
	const stranger = await env.signUp("Sam");
	const projectId = await createProject(owner, "Monsoon");
	await addMember(owner, projectId, editor, "editor");
	await addMember(owner, projectId, viewer, "viewer");
	const { boards } = await json<BoardsResponse>(
		await owner.get(`/api/projects/${projectId}/boards`),
	);
	const deskId = boards[0]?.id ?? "";
	if (options.connect !== false) {
		const saved = await admin.request("/api/admin/reader", {
			method: "PUT",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				kind: "scripted",
				model: options.model ?? "scripted",
				transcriptionModel: "scripted",
			}),
		});
		if (saved.status !== 200) {
			throw new Error(`connect failed: ${saved.status} ${await saved.text()}`);
		}
		if (options.enable !== false) {
			const enabled = await put(owner, `/api/projects/${projectId}/reader`, {
				enabled: true,
			});
			if (enabled.status !== 200) {
				throw new Error(`enable failed: ${enabled.status}`);
			}
		}
	}
	scriptedLog.length = 0;
	return { env, admin, owner, editor, viewer, stranger, projectId, deskId };
}

export function put(client: Client, path: string, body: unknown) {
	return client.request(path, {
		method: "PUT",
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
	});
}

export type Line = [type: string, text: string];

export const SAMPLE: Line[] = [
	["sceneHeading", "INT. KITCHEN - NIGHT"],
	["action", "Rain hammers the window. A brass key sits in the drawer."],
	["character", "MEERA"],
	["dialogue", "Where did you put the key?"],
	["character", "ARJUN"],
	["dialogue", "Nowhere you would look."],
	["sceneHeading", "EXT. HARBOUR - DAY"],
	["action", "Arjun walks along the wall, turning the key over in his hand."],
	["character", "MEERA"],
	["parenthetical", "(quietly)"],
	["dialogue", "You took it after all."],
	["sceneHeading", "INT. LIGHTHOUSE - NIGHT"],
	["action", "The lamp turns. Nobody is there."],
];

export function block(type: string, text: string): Y.XmlElement {
	const element = new Y.XmlElement(type);
	const content = new Y.XmlText();
	content.insert(0, text);
	element.insert(0, [content]);
	return element;
}

// Writes through the running real-time server, as a client edit would arrive.
export async function changeDoc(
	env: TestEnv,
	name: string,
	change: (doc: Y.Doc) => void,
): Promise<void> {
	const connection =
		await env.scene.realtime.hocuspocus.openDirectConnection(name);
	await connection.transact((doc) => change(doc));
	await connection.disconnect();
}

export async function writeScript(
	env: TestEnv,
	projectId: string,
	lines: Line[] = SAMPLE,
): Promise<void> {
	await changeDoc(env, scriptDocName(projectId), (doc) => {
		const fragment = doc.getXmlFragment("content");
		fragment.delete(0, fragment.length);
		fragment.insert(
			0,
			lines.map(([type, text]) => block(type, text)),
		);
	});
}

export type BoardItemFields = Record<string, unknown> & { id: string };

export async function writeBoardItems(
	env: TestEnv,
	boardId: string,
	list: BoardItemFields[],
): Promise<void> {
	await changeDoc(env, `board.${boardId}`, (doc) => {
		const items = doc.getMap<Y.Map<unknown>>("items");
		list.forEach((fields, index) => {
			const map = new Y.Map<unknown>();
			const base = { x: index * 300, y: 0, w: 240, h: 80, order: index + 1 };
			for (const [key, value] of Object.entries({ ...base, ...fields })) {
				if (key === "text" && typeof value === "string") {
					const text = new Y.Text();
					text.insert(0, value);
					map.set(key, text);
				} else {
					map.set(key, value);
				}
			}
			if (!("characterId" in fields) && fields.type !== "character") {
				map.set("characterId", null);
			}
			items.set(fields.id, map);
		});
	});
}

export async function readScriptText(
	env: TestEnv,
	projectId: string,
): Promise<string> {
	const doc = await env.scene.realtime.readDocument(scriptDocName(projectId));
	return doc.getXmlFragment("content").toString();
}

export async function events(response: Response): Promise<ReaderEvent[]> {
	const text = await response.text();
	return text
		.split("\n")
		.filter((line) => line.startsWith("data: "))
		.map((line) => JSON.parse(line.slice(6)) as ReaderEvent);
}

export function textOf(list: ReaderEvent[]): string {
	return list
		.map((event) => (event.type === "text" ? event.delta : ""))
		.join("");
}
