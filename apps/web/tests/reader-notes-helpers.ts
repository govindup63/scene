import {
	type NoteKind,
	READER_NOTES_MAP,
	type ReaderAnchor,
} from "@scene/shared";
import { Editor, type Extensions } from "@tiptap/core";
import { Collaboration } from "@tiptap/extension-collaboration";
import * as Y from "yjs";
import { scriptSchemaExtensions } from "../src/features/page/schema";

export function line(type: string, text: string): Y.XmlElement {
	const element = new Y.XmlElement(type);
	element.insert(0, [new Y.XmlText(text)]);
	return element;
}

export function scriptDoc(): Y.Doc {
	const doc = new Y.Doc();
	doc
		.getXmlFragment("content")
		.insert(0, [
			line("action", "Rain on the roof."),
			line("sceneHeading", "INT. KITCHEN - NIGHT"),
			line("action", "Meera opens the drawer."),
			line("character", "MEERA"),
			line("dialogue", "The key is gone."),
			line("sceneHeading", "EXT. STREET - DAY"),
			line("action", "Ravi runs."),
		]);
	return doc;
}

export function anchorAt(doc: Y.Doc, index: number): ReaderAnchor {
	return Y.relativePositionToJSON(
		Y.createRelativePositionFromTypeIndex(doc.getXmlFragment("content"), index),
	) as ReaderAnchor;
}

// A note written the way the server writes one (contracts/reader.md): a nested map per note.
export function addNote(
	doc: Y.Doc,
	index: number,
	{
		id = `n${index}-${Math.random().toString(36).slice(2, 8)}`,
		kind = "continuity" as NoteKind,
		text = "Meera cannot know this yet.",
		status = "open",
		createdAt = "2026-12-20T10:00:00.000Z",
	} = {},
): string {
	const content = doc.getXmlFragment("content");
	const element = content.get(index) as Y.XmlElement;
	const quote = (element.get(0) as Y.XmlText).toString();
	doc.transact(() => {
		const note = new Y.Map<unknown>();
		for (const [key, value] of Object.entries({
			id,
			kind,
			text,
			quote,
			anchor: anchorAt(doc, index),
			lineHash: "h",
			status,
			askedBy: { id: "u1", name: "Asha" },
			createdAt,
		}))
			note.set(key, value);
		doc.getMap(READER_NOTES_MAP).set(id, note);
	});
	return id;
}

// A script editor bound to a Yjs document, as the Page has it, with the extra extensions given.
export function boundEditor(doc: Y.Doc, extensions: Extensions): Editor {
	const editor = new Editor({
		extensions: [
			...scriptSchemaExtensions,
			Collaboration.configure({ document: doc, field: "content" }),
			...extensions,
		],
	});
	document.body.append(editor.view.dom);
	return editor;
}

// Two clients of one script, each change passed straight to the other, as the server would.
export function linkedDocs(): [Y.Doc, Y.Doc] {
	const a = scriptDoc();
	const b = new Y.Doc();
	Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
	a.on("update", (update: Uint8Array, origin: unknown) => {
		if (origin !== b) Y.applyUpdate(b, update, a);
	});
	b.on("update", (update: Uint8Array, origin: unknown) => {
		if (origin !== a) Y.applyUpdate(a, update, b);
	});
	return [a, b];
}
