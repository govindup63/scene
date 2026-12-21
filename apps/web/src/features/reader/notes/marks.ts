import type { NoteKind } from "@scene/shared";
import { type Editor, Extension } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type * as Y from "yjs";
import { KIND_LABELS, type NoteView, notesStore } from "./notes";

interface Mark {
	index: number;
	notes: { id: string; kind: NoteKind; text: string }[];
}

interface MarksState {
	show: boolean;
	marks: Mark[];
	set: DecorationSet;
}

const key = new PluginKey<MarksState>("readerNoteMarks");

export function markLabel(notes: Mark["notes"]): string {
	if (notes.length === 1) {
		const [note] = notes;
		return `Reader note, ${KIND_LABELS[note?.kind ?? "clarity"]}: ${note?.text}`;
	}
	const each = notes.map((note) => `${KIND_LABELS[note.kind]}: ${note.text}`);
	return `${notes.length} Reader notes. ${each.join(" ")}`;
}

// One mark per line holding open notes whose line is still there.
export function marksFor(notes: NoteView[]): Mark[] {
	const marks: Mark[] = [];
	for (const note of notes) {
		if (note.status !== "open" || note.index === null) continue;
		let mark = marks.find((candidate) => candidate.index === note.index);
		if (!mark) {
			mark = { index: note.index, notes: [] };
			marks.push(mark);
		}
		mark.notes.push({ id: note.id, kind: note.kind, text: note.text });
	}
	return marks;
}

function stroke(mark: Mark) {
	return () => {
		const button = document.createElement("button");
		button.type = "button";
		button.className = "reader-note-mark";
		button.tabIndex = 0;
		button.setAttribute("contenteditable", "false");
		button.setAttribute("aria-label", markLabel(mark.notes));
		button.dataset.readerNote = mark.notes.map((note) => note.id).join(" ");
		if (mark.notes.length > 1) button.dataset.count = String(mark.notes.length);
		return button;
	};
}

function markSet(doc: PmNode, marks: Mark[]): DecorationSet {
	const decorations: Decoration[] = [];
	const sorted = [...marks].sort((a, b) => a.index - b.index);
	let index = 0;
	let pos = 0;
	for (const mark of sorted) {
		if (mark.index >= doc.childCount) break;
		for (; index < mark.index; index++) pos += doc.child(index).nodeSize;
		decorations.push(
			Decoration.widget(pos + 1, stroke(mark), {
				side: -1,
				ignoreSelection: true,
				stopEvent: () => true,
				key: `note-${mark.notes.map((note) => `${note.id}:${note.kind}:${note.text}`).join("|")}`,
			}),
		);
	}
	return DecorationSet.create(doc, decorations);
}

// Shows the marks once the Reader is on for the project; notes stay in the document either way.
export function showNoteMarks(editor: Editor, show: boolean) {
	if (editor.isDestroyed || key.getState(editor.state)?.show === show) return;
	editor.view.dispatch(editor.state.tr.setMeta(key, { show }));
}

// The Reader's notes as short pencil strokes in the sheet's right margin, beside their lines.
// They are decorations: never in the document, never saved, never exported.
export const ReaderNoteMarks = Extension.create<{ document: Y.Doc | null }>({
	name: "readerNoteMarks",

	addOptions() {
		return { document: null };
	},

	addProseMirrorPlugins() {
		const doc = this.options.document;
		return [
			new Plugin<MarksState>({
				key,
				state: {
					init: () => ({ show: false, marks: [], set: DecorationSet.empty }),
					apply(tr, value, _old, state) {
						const meta = tr.getMeta(key) as
							| { show?: boolean; marks?: Mark[] }
							| undefined;
						if (meta) {
							const show = meta.show ?? value.show;
							const marks = meta.marks ?? value.marks;
							return {
								show,
								marks,
								set: show ? markSet(state.doc, marks) : DecorationSet.empty,
							};
						}
						if (!tr.docChanged) return value;
						return { ...value, set: value.set.map(tr.mapping, tr.doc) };
					},
				},
				props: {
					decorations: (state) => key.getState(state)?.set,
				},
				view(view) {
					if (!doc) return {};
					const store = notesStore(doc);
					let scheduled = false;
					let destroyed = false;
					// The script document changes while ProseMirror is updating its view (the
					// writer's own typing is written to it then), so marks are placed just after.
					const sync = () => {
						if (scheduled) return;
						scheduled = true;
						queueMicrotask(() => {
							scheduled = false;
							if (destroyed) return;
							const marks = marksFor(store.getSnapshot());
							const current = key.getState(view.state);
							// A mark is also drawn again when an edit took its widget with it (the
							// line was replaced by an equal one), though the notes are the same.
							if (
								current &&
								JSON.stringify(marks) === JSON.stringify(current.marks) &&
								(!current.show || current.set.find().length === marks.length)
							)
								return;
							view.dispatch(view.state.tr.setMeta(key, { marks }));
						});
					};
					const unsubscribe = store.subscribe(sync);
					sync();
					return {
						destroy() {
							destroyed = true;
							unsubscribe();
						},
					};
				},
			}),
		];
	},
});
