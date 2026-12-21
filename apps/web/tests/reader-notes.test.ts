import { READER_NOTES_MAP } from "@scene/shared";
import { describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import {
	groupNotes,
	notesStore,
	readNotes,
	setNoteStatus,
} from "../src/features/reader/notes/notes";
import { addNote, line, scriptDoc } from "./reader-notes-helpers";

describe("reading notes from the script document", () => {
	it("gives each note its line and the scene it is in", () => {
		const doc = scriptDoc();
		const id = addNote(doc, 4, { kind: "character" });
		const [note] = readNotes(doc);
		expect(note).toMatchObject({
			id,
			kind: "character",
			quote: "The key is gone.",
			status: "open",
			index: 4,
			scene: 1,
			heading: "INT. KITCHEN - NIGHT",
			askedBy: { name: "Asha" },
		});
	});

	it("puts a note before the first scene heading in no scene", () => {
		const doc = scriptDoc();
		addNote(doc, 0);
		expect(readNotes(doc)[0]).toMatchObject({
			index: 0,
			scene: null,
			heading: null,
		});
	});

	it("keeps a note on its line as lines are added and removed above it", () => {
		const doc = scriptDoc();
		addNote(doc, 4);
		const content = doc.getXmlFragment("content");
		content.insert(2, [line("action", "Thunder."), line("action", "Wind.")]);
		content.delete(0, 1);
		expect(readNotes(doc)[0]).toMatchObject({
			index: 5,
			quote: "The key is gone.",
		});
	});

	it("keeps a note on its line while the line itself is edited", () => {
		const doc = scriptDoc();
		addNote(doc, 4);
		const text = (doc.getXmlFragment("content").get(4) as Y.XmlElement).get(
			0,
		) as Y.XmlText;
		text.insert(0, "Look. ");
		expect(readNotes(doc)[0]?.index).toBe(4);
	});

	it("marks a note detached when its line is deleted, and keeps it", () => {
		const doc = scriptDoc();
		addNote(doc, 4);
		doc.getXmlFragment("content").delete(4, 1);
		const [note] = readNotes(doc);
		expect(note).toMatchObject({ index: null, scene: null, status: "open" });
		expect(note?.quote).toBe("The key is gone.");
	});

	it("skips entries that are not notes", () => {
		const doc = scriptDoc();
		addNote(doc, 2);
		doc.getMap(READER_NOTES_MAP).set("junk", new Y.Map());
		expect(readNotes(doc)).toHaveLength(1);
	});
});

describe("resolving and dismissing", () => {
	it("writes the status into the note's own map, and another client sees it", () => {
		const doc = scriptDoc();
		const id = addNote(doc, 2);
		const other = new Y.Doc();
		Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
		other.on("update", (update: Uint8Array) => Y.applyUpdate(doc, update));

		setNoteStatus(other, id, "resolved");
		expect(readNotes(doc)[0]?.status).toBe("resolved");
		const map = doc.getMap<Y.Map<unknown>>(READER_NOTES_MAP).get(id);
		expect(map?.get("status")).toBe("resolved");
		// The rest of the note is untouched.
		expect(map?.get("text")).toBe("Meera cannot know this yet.");
	});
});

describe("grouping", () => {
	it("groups open notes by scene in script order, with detached notes last", () => {
		const doc = scriptDoc();
		addNote(doc, 6, { id: "street" });
		addNote(doc, 4, { id: "key" });
		addNote(doc, 2, { id: "drawer" });
		addNote(doc, 3, { id: "gone" });
		addNote(doc, 0, { id: "rain" });
		addNote(doc, 2, { id: "done", status: "resolved" });
		doc.getXmlFragment("content").delete(3, 1);
		const groups = groupNotes(
			readNotes(doc).filter((n) => n.status === "open"),
		);
		expect(
			groups.map((group) => ({
				scene: group.scene,
				heading: group.heading,
				detached: group.detached,
				ids: group.notes.map((note) => note.id),
			})),
		).toEqual([
			{ scene: null, heading: null, detached: false, ids: ["rain"] },
			{
				scene: 1,
				heading: "INT. KITCHEN - NIGHT",
				detached: false,
				ids: ["drawer", "key"],
			},
			{
				scene: 2,
				heading: "EXT. STREET - DAY",
				detached: false,
				ids: ["street"],
			},
			{ scene: null, heading: null, detached: true, ids: ["gone"] },
		]);
	});
});

describe("the live list", () => {
	it("tells listeners when notes arrive or change, and keeps the same list otherwise", () => {
		const doc = scriptDoc();
		const store = notesStore(doc);
		const listener = vi.fn();
		const unsubscribe = store.subscribe(listener);
		const before = store.getSnapshot();
		expect(store.getSnapshot()).toBe(before);
		expect(before).toEqual([]);

		const id = addNote(doc, 2);
		expect(listener).toHaveBeenCalled();
		const after = store.getSnapshot();
		expect(after).toHaveLength(1);

		// Typing inside a line moves nothing, so the list is the same object.
		(
			(doc.getXmlFragment("content").get(6) as Y.XmlElement).get(0) as Y.XmlText
		).insert(0, "Slowly, ");
		expect(store.getSnapshot()).toBe(after);

		setNoteStatus(doc, id, "dismissed");
		expect(store.getSnapshot()[0]?.status).toBe("dismissed");
		unsubscribe();
	});

	it("is the same store for the same document", () => {
		const doc = scriptDoc();
		expect(notesStore(doc)).toBe(notesStore(doc));
	});
});
