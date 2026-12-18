import {
	type ElementType,
	locations,
	normalizeCharacterName,
	type ScriptElement,
} from "@scene/script";
import { type Editor, Extension } from "@tiptap/core";
import { type EditorState, Plugin, PluginKey } from "@tiptap/pm/state";
import { useMemo } from "react";
import { useCharacters } from "../characters/queries";
import { useProject } from "../projects/ProjectContext";
import { elementTypeOf } from "./schema";

export interface CompletionQuery {
	kind: "character" | "location";
	query: string;
	// Offset in the line's text where the completed part starts.
	from: number;
}

export interface CompletionPopup {
	kind: CompletionQuery["kind"];
	items: string[];
	index: number;
	// Document range the accepted item replaces.
	from: number;
	to: number;
}

const MAX_ITEMS = 8;
const HEADING_PREFIX = /^((?:INT\.?\/EXT|INT|EXT|EST|I\/E)\.?\s+)/i;

export function completionQuery(
	type: ElementType,
	text: string,
): CompletionQuery | null {
	if (type === "character") {
		const query = text.trim().toUpperCase();
		return query === "" ? null : { kind: "character", query, from: 0 };
	}
	if (type === "scene_heading") {
		const prefix = HEADING_PREFIX.exec(text)?.[1];
		if (!prefix) return null;
		const rest = text.slice(prefix.length);
		if (rest.trim() === "" || rest.includes(" -")) return null;
		return { kind: "location", query: rest.toUpperCase(), from: prefix.length };
	}
	return null;
}

export function completionItems(
	query: CompletionQuery,
	elements: ScriptElement[],
	extraNames: string[],
): string[] {
	let candidates: string[];
	if (query.kind === "character") {
		candidates = [];
		const names = elements
			.filter((element) => element.type === "character")
			.map((element) => element.content.map((run) => run.text).join(""))
			.concat(extraNames);
		for (const raw of names) {
			const name = normalizeCharacterName(raw);
			if (name !== "" && !candidates.includes(name)) candidates.push(name);
		}
	} else {
		candidates = locations(elements);
	}
	return candidates
		.filter((item) => item.startsWith(query.query) && item !== query.query)
		.slice(0, MAX_ITEMS);
}

interface PluginValue {
	popup: CompletionPopup | null;
	// "<line start>:<text>" of a line where the writer dismissed or accepted a completion.
	quiet: string | null;
}

type Meta =
	| { type: "move"; delta: number }
	| { type: "quiet"; key: string }
	| { type: "refresh" };

const completionKey = new PluginKey<PluginValue>("scriptCompletion");

export function completionState(state: EditorState): CompletionPopup | null {
	return completionKey.getState(state)?.popup ?? null;
}

function lineKey(state: EditorState): string | null {
	const { $from } = state.selection;
	if ($from.depth < 1) return null;
	return `${$from.before(1)}:${$from.parent.textContent}`;
}

function computePopup(
	state: EditorState,
	extraNames: string[],
	previous: CompletionPopup | null,
): CompletionPopup | null {
	const { selection } = state;
	if (!selection.empty) return null;
	const { $from } = selection;
	if ($from.depth < 1 || $from.parentOffset !== $from.parent.content.size)
		return null;
	const type = elementTypeOf($from.parent.type.name);
	if (!type) return null;
	const query = completionQuery(type, $from.parent.textContent);
	if (!query) return null;
	const here = $from.index(0);
	const elements: ScriptElement[] = [];
	state.doc.forEach((node, _offset, index) => {
		const nodeType = elementTypeOf(node.type.name);
		if (index === here) return;
		if (nodeType !== "character" && nodeType !== "scene_heading") return;
		elements.push({ type: nodeType, content: [{ text: node.textContent }] });
	});
	const items = completionItems(
		query,
		elements,
		query.kind === "character" ? extraNames : [],
	);
	if (items.length === 0) return null;
	const start = $from.start();
	const sameList =
		previous !== null &&
		previous.items.length === items.length &&
		previous.items.every((item, i) => item === items[i]);
	return {
		kind: query.kind,
		items,
		index: sameList ? previous.index : 0,
		from: start + query.from,
		to: $from.end(),
	};
}

function accept(editor: Editor, popup: CompletionPopup) {
	const item = popup.items[popup.index];
	if (item === undefined) return;
	const tr = editor.state.tr.insertText(item, popup.from, popup.to);
	const after = editor.state.apply(tr);
	const key = lineKey(after);
	if (key) tr.setMeta(completionKey, { type: "quiet", key } satisfies Meta);
	editor.view.dispatch(tr);
}

export function setExtraCharacterNames(editor: Editor, names: string[]) {
	editor.storage.scriptCompletion.extraNames = names;
	if (editor.isDestroyed) return;
	editor.view.dispatch(
		editor.state.tr.setMeta(completionKey, { type: "refresh" } satisfies Meta),
	);
}

declare module "@tiptap/core" {
	interface Storage {
		scriptCompletion: { extraNames: string[] };
	}
}

export const ScriptCompletion = Extension.create<
	Record<string, never>,
	{ extraNames: string[] }
>({
	name: "scriptCompletion",
	priority: 300,

	addStorage() {
		return { extraNames: [] };
	},

	addProseMirrorPlugins() {
		const editor = this.editor;
		const storage = this.storage;
		return [
			new Plugin<PluginValue>({
				key: completionKey,
				state: {
					init: () => ({ popup: null, quiet: null }),
					apply(tr, value, _old, state) {
						const meta = tr.getMeta(completionKey) as Meta | undefined;
						if (meta?.type === "move" && value.popup) {
							const count = value.popup.items.length;
							const index = (value.popup.index + meta.delta + count) % count;
							return { ...value, popup: { ...value.popup, index } };
						}
						const quiet = meta?.type === "quiet" ? meta.key : value.quiet;
						if (quiet !== null && quiet === lineKey(state)) {
							return { popup: null, quiet };
						}
						if (!editor.isEditable) return { popup: null, quiet: null };
						return {
							popup: computePopup(state, storage.extraNames, value.popup),
							quiet: null,
						};
					},
				},
				props: {
					handleKeyDown(view, event) {
						const popup = completionState(view.state);
						if (!popup || event.isComposing) return false;
						const move = (delta: number) =>
							view.dispatch(
								view.state.tr.setMeta(completionKey, {
									type: "move",
									delta,
								} satisfies Meta),
							);
						switch (event.key) {
							case "ArrowDown":
								move(1);
								return true;
							case "ArrowUp":
								move(-1);
								return true;
							case "Enter":
							case "Tab":
								if (event.shiftKey) return false;
								accept(editor, popup);
								return true;
							case "Escape": {
								const key = lineKey(view.state);
								if (key)
									view.dispatch(
										view.state.tr.setMeta(completionKey, {
											type: "quiet",
											key,
										} satisfies Meta),
									);
								return true;
							}
							default:
								return false;
						}
					},
				},
			}),
		];
	},
});

export function acceptCompletion(editor: Editor, index: number) {
	const popup = completionState(editor.state);
	if (!popup) return;
	accept(editor, { ...popup, index });
}

// Names of the project's characters, offered alongside the names already in the script.
export function useExtraCharacterNames(): string[] {
	const { project } = useProject();
	const characters = useCharacters(project.id);
	return useMemo(
		() => characters.map((character) => normalizeCharacterName(character.name)),
		[characters],
	);
}
