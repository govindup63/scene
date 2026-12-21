import type { ReaderAnchor } from "@scene/shared";
import { type Editor, Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { useEffect, useSyncExternalStore } from "react";
import * as Y from "yjs";
import "./references.css";

// How long a cited line keeps the highlighter (DESIGN.md, The Reader, Motion).
export const CITE_MS = 1200;

function liveItem(doc: Y.Doc, id: Y.ID): Y.Item | null {
	const state = Y.getState(doc.store, id.client);
	if (state <= id.clock) return null;
	let struct = Y.getItem(doc.store, id);
	// An undone deletion brings an element back as a new item that points from the old one.
	while (struct instanceof Y.Item && struct.redone) {
		if (Y.getState(doc.store, struct.redone.client) <= struct.redone.clock)
			break;
		struct = Y.getItem(doc.store, struct.redone);
	}
	return struct instanceof Y.Item && !struct.deleted ? struct : null;
}

// The index of `item` among the visible children of its parent.
function indexOf(item: Y.Item): number {
	let index = 0;
	for (let n = item.left; n !== null; n = n.left)
		if (!n.deleted && n.countable) index += n.length;
	return index;
}

export function elementText(element: Y.XmlElement): string {
	let text = "";
	for (const child of element.toArray())
		if (child instanceof Y.XmlText)
			for (const piece of child.toDelta() as { insert: unknown }[])
				if (typeof piece.insert === "string") text += piece.insert;
	return text;
}

// Changing a line's element type (action to dialogue) makes the editor delete the element and
// put a new one with the same text in its place. That new element is the nearest live neighbour
// of the deleted one; it is taken as the same line only when its text is exactly `quote`.
function replacement(doc: Y.Doc, id: Y.ID, quote: string): Y.Item | null {
	if (Y.getState(doc.store, id.client) <= id.clock) return null;
	const dead = Y.getItem(doc.store, id);
	if (!(dead instanceof Y.Item) || !dead.deleted) return null;
	if (dead.parent !== doc.getXmlFragment("content")) return null;
	for (const step of ["right", "left"] as const) {
		let n = dead[step];
		while (n?.deleted) n = n[step];
		const type = n?.content instanceof Y.ContentType ? n.content.type : null;
		if (n && type instanceof Y.XmlElement && elementText(type) === quote)
			return n;
	}
	return null;
}

// The index of the script element an anchor points at, in the document as it is now, or null
// when that line has been deleted. With the line's text as it was, a line whose element type
// changed is still found.
export function resolveAnchor(
	doc: Y.Doc,
	anchor: ReaderAnchor,
	quote?: string,
): number | null {
	if (!anchor.item) return null;
	const content = doc.getXmlFragment("content");
	let item = liveItem(doc, anchor.item);
	while (item) {
		if (item.parent === content) return indexOf(item);
		const parent = item.parent;
		if (!(parent instanceof Y.AbstractType) || !parent._item) return null;
		item = parent._item.deleted ? null : parent._item;
	}
	if (quote === undefined) return null;
	const moved = replacement(doc, anchor.item, quote);
	return moved ? indexOf(moved) : null;
}

const citeKey = new PluginKey<DecorationSet>("readerCite");

// The highlighter behind a cited line. It follows the line through edits and is taken away by
// a timer, so the fade is the only thing that moves.
export const ReaderCite = Extension.create({
	name: "readerCite",
	addProseMirrorPlugins() {
		return [
			new Plugin<DecorationSet>({
				key: citeKey,
				state: {
					init: () => DecorationSet.empty,
					apply(tr, set) {
						const meta = tr.getMeta(citeKey) as
							| { from: number; to: number }
							| "clear"
							| undefined;
						if (meta === "clear") return DecorationSet.empty;
						if (meta)
							return DecorationSet.create(tr.doc, [
								Decoration.inline(meta.from, meta.to, {
									class: "reader-cited",
								}),
							]);
						return set.map(tr.mapping, tr.doc);
					},
				},
				props: {
					decorations: (state) => citeKey.getState(state),
				},
			}),
		];
	},
});

const timers = new WeakMap<Editor, ReturnType<typeof setTimeout>>();

function prefersReducedMotion(): boolean {
	return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

// Scrolls the page to the cited line, puts the cursor at its start, and marks it. Returns false,
// changing nothing, when the line is gone. With `focus: false` the keyboard stays where it is
// (a note chosen in the panel keeps it).
export function citeLine(
	editor: Editor,
	doc: Y.Doc,
	anchor: ReaderAnchor,
	{ focus = true, quote }: { focus?: boolean; quote?: string } = {},
): boolean {
	const index = resolveAnchor(doc, anchor, quote);
	const { state } = editor;
	if (index === null || index >= state.doc.childCount) return false;
	let pos = 0;
	for (let i = 0; i < index; i++) pos += state.doc.child(i).nodeSize;
	const node = state.doc.child(index);
	const chain = editor.chain();
	if (focus) chain.focus(undefined, { scrollIntoView: false });
	chain
		.setTextSelection(pos + 1)
		.setMeta(citeKey, { from: pos + 1, to: pos + node.nodeSize - 1 })
		.run();
	const dom = editor.view.nodeDOM(pos);
	if (dom instanceof HTMLElement)
		dom.scrollIntoView?.({
			block: "center",
			behavior: prefersReducedMotion() ? "auto" : "smooth",
		});
	clearTimeout(timers.get(editor));
	timers.set(
		editor,
		setTimeout(() => {
			if (!editor.isDestroyed)
				editor.view.dispatch(editor.state.tr.setMeta(citeKey, "clear"));
		}, CITE_MS),
	);
	return true;
}

// References whose line was found gone where the script was not open to check (on the Desk,
// the answer is followed to the Script, and the line turns out to be deleted).
const goneAnchors = new Set<string>();
const goneListeners = new Set<() => void>();

function anchorKey(anchor: ReaderAnchor): string {
	return JSON.stringify(anchor);
}

function markGone(anchor: ReaderAnchor) {
	goneAnchors.add(anchorKey(anchor));
	for (const listener of goneListeners) listener();
}

// Whether a reference's line is gone: checked against the live script when it is open, and
// kept up to date as it changes.
export function useLineGone(
	anchor: ReaderAnchor,
	doc: Y.Doc | null,
	quote?: string,
): boolean {
	return useSyncExternalStore(
		(listener) => {
			goneListeners.add(listener);
			doc?.on("update", listener);
			return () => {
				goneListeners.delete(listener);
				doc?.off("update", listener);
			};
		},
		() =>
			doc
				? resolveAnchor(doc, anchor, quote) === null
				: goneAnchors.has(anchorKey(anchor)),
	);
}

let pendingCite: { anchor: ReaderAnchor; quote?: string } | null = null;

// A script reference followed from the Desk is cited once the Script has opened and synced.
export function citeOnArrival(anchor: ReaderAnchor, quote?: string) {
	pendingCite = { anchor, quote };
}

export function useCiteOnArrival(
	editor: Editor | null,
	doc: Y.Doc | null,
	synced: boolean,
) {
	useEffect(() => {
		if (!editor || !doc || !synced || !pendingCite) return;
		const { anchor, quote } = pendingCite;
		pendingCite = null;
		if (!citeLine(editor, doc, anchor, { quote })) markGone(anchor);
	}, [editor, doc, synced]);
}

// Cites the line in the open script, or marks the reference gone.
export function followScriptRef(
	editor: Editor,
	doc: Y.Doc,
	anchor: ReaderAnchor,
	quote?: string,
) {
	if (!citeLine(editor, doc, anchor, { quote })) markGone(anchor);
}
