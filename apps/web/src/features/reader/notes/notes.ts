import {
	type NoteKind,
	type NoteStatus,
	READER_NOTES_MAP,
	type ReaderAnchor,
	type ReaderNote,
	readerNote,
} from "@scene/shared";
import { useSyncExternalStore } from "react";
import * as Y from "yjs";
import { elementText, resolveAnchor } from "../ask/references";

export const KIND_LABELS: Record<NoteKind, string> = {
	continuity: "Continuity",
	character: "Character",
	setup_payoff: "Setup and payoff",
	clarity: "Clarity",
};

// A note as the panel and the margin show it: where its line is now, or null once the line is
// gone (detached, which is computed and never stored), and the scene that line is in.
export interface NoteView extends ReaderNote {
	index: number | null;
	scene: number | null;
	heading: string | null;
}

// Where each scene starts, in script order.
function sceneStarts(doc: Y.Doc): { index: number; heading: string }[] {
	const starts: { index: number; heading: string }[] = [];
	doc
		.getXmlFragment("content")
		.toArray()
		.forEach((node, index) => {
			if (node instanceof Y.XmlElement && node.nodeName === "sceneHeading")
				starts.push({ index, heading: elementText(node) });
		});
	return starts;
}

export function readNotes(doc: Y.Doc): NoteView[] {
	const map = doc.getMap<unknown>(READER_NOTES_MAP);
	if (map.size === 0) return [];
	const starts = sceneStarts(doc);
	const notes: NoteView[] = [];
	for (const entry of map.values()) {
		if (!(entry instanceof Y.Map)) continue;
		const parsed = readerNote.safeParse(entry.toJSON());
		if (!parsed.success) continue;
		const index = resolveAnchor(doc, parsed.data.anchor, parsed.data.quote);
		let scene: number | null = null;
		let heading: string | null = null;
		if (index !== null) {
			starts.forEach((start, i) => {
				if (start.index > index) return;
				scene = i + 1;
				heading = start.heading;
			});
		}
		notes.push({ ...parsed.data, index, scene, heading });
	}
	return notes.sort(
		(a, b) =>
			(a.index ?? Number.POSITIVE_INFINITY) -
				(b.index ?? Number.POSITIVE_INFINITY) ||
			a.createdAt.localeCompare(b.createdAt),
	);
}

// Notes still found only through their line's text (the line's element type was changed) are
// anchored again to the element now holding the line, so later edits to its text keep them.
// Returns how many moved. Run by those who may change notes.
export function healNotes(doc: Y.Doc): number {
	const moves: [Y.Map<unknown>, ReaderAnchor][] = [];
	for (const entry of doc.getMap<unknown>(READER_NOTES_MAP).values()) {
		if (!(entry instanceof Y.Map)) continue;
		const parsed = readerNote.safeParse(entry.toJSON());
		if (!parsed.success) continue;
		if (resolveAnchor(doc, parsed.data.anchor) !== null) continue;
		const index = resolveAnchor(doc, parsed.data.anchor, parsed.data.quote);
		if (index === null) continue;
		const anchor = Y.relativePositionToJSON(
			Y.createRelativePositionFromTypeIndex(
				doc.getXmlFragment("content"),
				index,
			),
		) as ReaderAnchor;
		moves.push([entry, anchor]);
	}
	if (moves.length > 0)
		doc.transact(() => {
			for (const [note, anchor] of moves) note.set("anchor", anchor);
		});
	return moves.length;
}

export function setNoteStatus(doc: Y.Doc, id: string, status: NoteStatus) {
	const note = doc.getMap<unknown>(READER_NOTES_MAP).get(id);
	if (note instanceof Y.Map) note.set("status", status);
}

export interface NoteGroup {
	key: string;
	scene: number | null;
	heading: string | null;
	detached: boolean;
	notes: NoteView[];
}

// Notes under the scene their line is in, in script order; notes whose line is gone come last.
export function groupNotes(notes: NoteView[]): NoteGroup[] {
	const groups: NoteGroup[] = [];
	const detached: NoteView[] = [];
	for (const note of notes) {
		if (note.index === null) {
			detached.push(note);
			continue;
		}
		const key = `scene-${note.scene ?? 0}`;
		let group = groups.find((candidate) => candidate.key === key);
		if (!group) {
			group = {
				key,
				scene: note.scene,
				heading: note.heading,
				detached: false,
				notes: [],
			};
			groups.push(group);
		}
		group.notes.push(note);
	}
	if (detached.length > 0)
		groups.push({
			key: "detached",
			scene: null,
			heading: null,
			detached: true,
			notes: detached,
		});
	return groups;
}

export interface NotesStore {
	subscribe: (listener: () => void) => () => void;
	getSnapshot: () => NoteView[];
}

const EMPTY: NoteView[] = [];
const stores = new WeakMap<Y.Doc, NotesStore>();

// The notes in one script document, kept up to date as it changes here or anywhere else. The
// list is a new object only when a note or its place changed, so typing inside a line does not
// draw the notes again.
export function notesStore(doc: Y.Doc): NotesStore {
	const known = stores.get(doc);
	if (known) return known;
	let snapshot = readNotes(doc);
	let key = JSON.stringify(snapshot);
	let stale = false;
	const listeners = new Set<() => void>();
	const onUpdate = () => {
		stale = true;
		for (const listener of listeners) listener();
	};
	const store: NotesStore = {
		subscribe(listener) {
			if (listeners.size === 0) doc.on("update", onUpdate);
			listeners.add(listener);
			stale = true;
			return () => {
				listeners.delete(listener);
				if (listeners.size === 0) doc.off("update", onUpdate);
			};
		},
		getSnapshot() {
			if (!stale && listeners.size > 0) return snapshot;
			stale = false;
			const next = readNotes(doc);
			const nextKey = JSON.stringify(next);
			if (nextKey !== key) {
				snapshot = next.length === 0 ? EMPTY : next;
				key = nextKey;
			}
			return snapshot;
		},
	};
	stores.set(doc, store);
	return store;
}

const noDoc: NotesStore = {
	subscribe: () => () => {},
	getSnapshot: () => EMPTY,
};

export function useNotes(doc: Y.Doc | null): NoteView[] {
	const store = doc ? notesStore(doc) : noDoc;
	return useSyncExternalStore(store.subscribe, store.getSnapshot);
}

// The note the writer last chose, from the panel or from its mark in the margin. A mark asks
// for its card to take focus once the panel shows it.
let selected: string | null = null;
let focusPending = false;
// Counts selections, so choosing the same note again is still a change to listeners.
let selections = 0;
const selectionListeners = new Set<() => void>();

export function selectNote(id: string | null, { focus = false } = {}) {
	selected = id;
	focusPending = focus;
	selections++;
	for (const listener of selectionListeners) listener();
}

function subscribeSelection(listener: () => void) {
	selectionListeners.add(listener);
	return () => {
		selectionListeners.delete(listener);
	};
}

export function useSelectedNote(): string | null {
	return useSyncExternalStore(subscribeSelection, () => selected);
}

export function useSelectionCount(): number {
	return useSyncExternalStore(subscribeSelection, () => selections);
}

// True once for a selection made with `focus`.
export function takeNoteFocus(): boolean {
	const pending = focusPending;
	focusPending = false;
	return pending;
}
