import {
	detectElementType,
	type ElementType,
	FORMATS,
	type FormatId,
	nextElementType,
} from "@scene/script";
import { type Editor, Extension } from "@tiptap/core";
import { isChangeOrigin } from "@tiptap/extension-collaboration";
import {
	type EditorState,
	Plugin,
	PluginKey,
	TextSelection,
	type Transaction,
} from "@tiptap/pm/state";
import { elementNodeType, elementTypeOf, NODE_NAMES } from "./schema";

export const ELEMENT_SHORTCUTS: { type: ElementType; key: string }[] = [
	{ type: "scene_heading", key: "Mod-1" },
	{ type: "action", key: "Mod-2" },
	{ type: "character", key: "Mod-3" },
	{ type: "dialogue", key: "Mod-4" },
	{ type: "parenthetical", key: "Mod-5" },
	{ type: "transition", key: "Mod-6" },
	{ type: "shot", key: "Mod-7" },
];

export function currentElementType(state: EditorState): ElementType {
	return elementTypeOf(state.selection.$from.parent.type.name) ?? "action";
}

function availableIn(editor: Editor): ElementType[] {
	const format = (editor.extensionManager.extensions.find(
		(extension) => extension.name === "scriptKeymap",
	)?.options.format ?? "film") as FormatId;
	return FORMATS[format].available;
}

// Where the writer last chose an element by hand; detection leaves that line alone.
const manualKey = new PluginKey<number | null>("scriptManualElement");

function blockStart(state: EditorState): number {
	return state.selection.$from.before(1);
}

// Changes the block holding the cursor; a line that becomes a parenthetical loses typed parentheses.
function retype(tr: Transaction, pos: number, type: ElementType) {
	const node = tr.doc.nodeAt(pos);
	if (!node) return;
	tr.setNodeMarkup(pos, elementNodeType(tr.doc.type.schema, type));
	if (type !== "parenthetical") return;
	const text = node.textContent;
	if (text.length >= 2 && text.startsWith("(") && text.endsWith(")")) {
		const end = pos + 1 + node.content.size;
		tr.delete(end - 1, end);
		tr.delete(pos + 1, pos + 2);
	}
}

export function setElementType(editor: Editor, type: ElementType): boolean {
	if (!editor.isEditable || !availableIn(editor).includes(type)) return false;
	const { state } = editor;
	const pos = blockStart(state);
	const tr = state.tr;
	retype(tr, pos, type);
	tr.setMeta(manualKey, pos);
	editor.view.dispatch(tr);
	return true;
}

function handleEnter(editor: Editor): boolean {
	if (!editor.isEditable) return false;
	if (!editor.state.selection.empty) editor.commands.deleteSelection();
	const { state } = editor;
	const { $from } = state.selection;
	const parent = $from.parent;
	const current = elementTypeOf(parent.type.name) ?? "action";
	const isEmpty = parent.content.size === 0;
	const start = $from.before(1);

	if (isEmpty && (current === "dialogue" || current === "character")) {
		return setElementType(editor, "action");
	}
	if (!isEmpty && $from.parentOffset === 0) {
		const tr = state.tr.insert(start, parent.type.create());
		editor.view.dispatch(tr.scrollIntoView());
		return true;
	}
	if ($from.parentOffset < parent.content.size) {
		return editor.commands.splitBlock({ keepMarks: false });
	}
	let next = nextElementType(current, "enter", isEmpty);
	if (!availableIn(editor).includes(next)) next = "action";
	const tr = state.tr;
	const after = start + parent.nodeSize;
	tr.insert(after, elementNodeType(state.schema, next).create());
	tr.setSelection(TextSelection.create(tr.doc, after + 1));
	tr.setStoredMarks([]);
	editor.view.dispatch(tr.scrollIntoView());
	return true;
}

function handleTab(editor: Editor, key: "tab" | "shift-tab"): boolean {
	if (!editor.isEditable) return false;
	const { $from } = editor.state.selection;
	const current = currentElementType(editor.state);
	const next = nextElementType(current, key, $from.parent.content.size === 0);
	setElementType(editor, next);
	// Tab never moves focus out of the page.
	return true;
}

function detectionPlugin(editor: Editor) {
	return new Plugin<number | null>({
		key: manualKey,
		state: {
			init: () => null,
			apply(tr, value, _old, newState) {
				const meta = tr.getMeta(manualKey) as number | null | undefined;
				if (meta !== undefined) return meta;
				if (value === null) return null;
				const mapped = tr.mapping.map(value);
				// Leaving the line ends the writer's choice for it.
				return newState.selection.$from.depth >= 1 &&
					newState.selection.$from.before(1) === mapped
					? mapped
					: null;
			},
		},
		props: {
			handleTextInput(view, from, to, text) {
				const { $from } = view.state.selection;
				if ($from.parent.type.name !== NODE_NAMES.parenthetical) return false;
				const atStart = $from.parentOffset === 0 && from === to;
				const atEnd = $from.parentOffset === $from.parent.content.size;
				return (text === "(" && atStart) || (text === ")" && atEnd);
			},
		},
		appendTransaction(transactions, _old, state) {
			if (!editor.isEditable) return null;
			const local = transactions.some(
				(tr) =>
					tr.docChanged &&
					!isChangeOrigin(tr) &&
					tr.getMeta(manualKey) === undefined,
			);
			if (!local) return null;
			const { $from } = state.selection;
			if ($from.depth < 1) return null;
			const pos = $from.before(1);
			if (manualKey.getState(state) === pos) return null;
			const current = elementTypeOf($from.parent.type.name);
			const index = $from.index(0);
			const previous =
				index > 0 ? elementTypeOf(state.doc.child(index - 1).type.name) : null;
			const detected = detectElementType($from.parent.textContent, previous);
			if (!detected || detected === current) return null;
			const allowed =
				current === "action" ||
				(current === "dialogue" && detected === "parenthetical");
			if (!allowed || !availableIn(editor).includes(detected)) return null;
			const tr = state.tr;
			retype(tr, pos, detected);
			return tr;
		},
	});
}

export const ScriptKeymap = Extension.create<{ format: FormatId }>({
	name: "scriptKeymap",
	priority: 200,

	addOptions() {
		return { format: "film" };
	},

	addKeyboardShortcuts() {
		const shortcuts: Record<string, () => boolean> = {
			Enter: () => handleEnter(this.editor),
			Tab: () => handleTab(this.editor, "tab"),
			"Shift-Tab": () => handleTab(this.editor, "shift-tab"),
		};
		for (const { type, key } of ELEMENT_SHORTCUTS) {
			shortcuts[key] = () => {
				setElementType(this.editor, type);
				return true;
			};
		}
		return shortcuts;
	},

	addProseMirrorPlugins() {
		return [detectionPlugin(this.editor)];
	},
});
