import { elementsToPm, type PmBlock } from "@scene/script";
import type {
	ScriptElementData,
	SuggestMode,
	SuggestRequest,
} from "@scene/shared";
import { type Editor, Extension } from "@tiptap/core";
import type { Node as PmNode, Schema, Slice } from "@tiptap/pm/model";
import {
	type EditorState,
	Plugin,
	PluginKey,
	TextSelection,
	type Transaction,
} from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import * as Y from "yjs";
import { buttonClass } from "../../../components/Button";
import { shortcutKeys } from "../../../components/KeyCap";
import { isShortcut } from "../../../lib/keys";
import { elementTypeOf } from "../../page/schema";
import type { Failure } from "../failures";
import type { PencilTarget } from "./target";

export const ACCEPT_SHORTCUT = "Mod-Enter";
export const CHANGED_NOTICE =
	"The text changed, so the suggestion was put away.";
const NOTICE_MS = 6000;

// A suggestion the writer asked for. It lives only in this editor's state: it is not in the
// document, so it is never saved, exported, or seen by anyone else.
export interface Pending {
	id: number;
	mode: SuggestMode;
	body: SuggestRequest;
	target: PencilTarget;
	// The text the suggestion is for, as it was when asked; any change to it puts the
	// suggestion away.
	original: Slice;
	status: "reading" | "ready" | "failed";
	alternatives: ScriptElementData[][];
	chosen: number;
	failure: Failure | null;
	retry: () => void;
}

interface PencilState {
	pending: Pending | null;
	notice: { pos: number; text: string } | null;
	set: DecorationSet;
}

type Meta =
	| { type: "start"; pending: Pending }
	| {
			type: "alternative";
			id: number;
			index: number;
			elements: ScriptElementData[];
	  }
	| { type: "finish"; id: number; failure: Failure | null }
	| { type: "choose"; chosen: number }
	| { type: "discard" }
	| { type: "clear-notice" };

const key = new PluginKey<PencilState>("readerPencil");
let nextId = 1;

// Requests still running, by suggestion id; one is stopped when its suggestion goes away.
const controllers = new Map<number, AbortController>();

export function pendingSuggestion(state: EditorState): Pending | null {
	return key.getState(state)?.pending ?? null;
}

export function suggestionNotice(state: EditorState): string | null {
	return key.getState(state)?.notice?.text ?? null;
}

// Where the suggestion is drawn: under the last line it is for.
function belowTarget(doc: PmNode, target: PencilTarget): number {
	if (target.kind !== "words") return target.to;
	return doc.resolve(target.to).after(1);
}

const SVG = "http://www.w3.org/2000/svg";
// Lucide's Glasses, the Reader's mark, drawn here because these decorations are plain DOM.
const GLASSES: [string, Record<string, string>][] = [
	["circle", { cx: "6", cy: "15", r: "4" }],
	["circle", { cx: "18", cy: "15", r: "4" }],
	["path", { d: "M14 15a2 2 0 0 0-2-2 2 2 0 0 0-2 2" }],
	["path", { d: "M2.5 13 5 7c.7-1.3 1.4-2 3-2" }],
	["path", { d: "M21.5 13 19 7c-.7-1.3-1.5-2-3-2" }],
];

function element<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	className = "",
	text?: string,
): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

function readerLabel(reading: boolean): HTMLElement {
	const label = element("p", "reader-suggestion-label");
	const svg = document.createElementNS(SVG, "svg");
	for (const [name, value] of Object.entries({
		width: "16",
		height: "16",
		viewBox: "0 0 24 24",
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "1.5",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
		"aria-hidden": "true",
	}))
		svg.setAttribute(name, value);
	for (const [name, attributes] of GLASSES) {
		const shape = document.createElementNS(SVG, name);
		for (const [attribute, value] of Object.entries(attributes))
			shape.setAttribute(attribute, value);
		svg.append(shape);
	}
	label.append(svg, reading ? "Reading" : "Reader");
	return label;
}

function keys(spec: string): HTMLElement {
	const group = element("span", "reader-suggestion-keys");
	group.setAttribute("aria-hidden", "true");
	for (const name of shortcutKeys(spec))
		group.append(element("kbd", "keycap", name));
	return group;
}

function barButton(
	label: string,
	variant: "primary" | "ghost",
	shortcut: string | null,
	onClick: () => void,
): HTMLButtonElement {
	const button = element("button", buttonClass({ variant, size: "sm" }), label);
	button.type = "button";
	if (shortcut) button.append(keys(shortcut));
	button.addEventListener("mousedown", (event) => event.preventDefault());
	button.addEventListener("click", onClick);
	return button;
}

// One alternative, laid out as script elements with the format's own element styles. Part of a
// line is shown in the style of the line it belongs to.
function alternative(
	elements: ScriptElementData[],
	hostType: string | null,
): HTMLElement[] {
	return elements.map((item) => {
		const line = element("p");
		line.dataset.element = hostType ?? item.type;
		for (const run of item.content) {
			let node: Node = document.createTextNode(run.text);
			for (const [mark, tag] of [
				["underline", "u"],
				["italic", "em"],
				["bold", "strong"],
			] as const) {
				if (!run[mark]) continue;
				const wrap = element(tag);
				wrap.append(node);
				node = wrap;
			}
			line.append(node);
		}
		return line;
	});
}

function suggestionDom(editor: Editor, pending: Pending, doc: PmNode) {
	return () => {
		const box = element("div", "reader-suggestion");
		box.setAttribute("contenteditable", "false");
		box.setAttribute("role", "group");
		box.setAttribute("aria-label", "Suggestion from the Reader");
		box.dataset.status = pending.status;
		const lineType =
			pending.target.kind === "words"
				? elementTypeOf(doc.resolve(pending.target.from).parent.type.name)
				: null;

		if (pending.alternatives.length === 0 && pending.status === "reading")
			box.append(readerLabel(true));
		if (pending.alternatives.length > 0) {
			const list = element("div", "reader-suggestion-list");
			list.setAttribute("role", "listbox");
			list.setAttribute(
				"aria-label",
				pending.alternatives.length > 1 ? "Alternatives" : "Suggestion",
			);
			pending.alternatives.forEach((elements, index) => {
				const option = element("div", "reader-alternative");
				option.setAttribute("role", "option");
				option.setAttribute("aria-selected", String(index === pending.chosen));
				option.append(...alternative(elements, lineType));
				option.addEventListener("mousedown", (event) => event.preventDefault());
				option.addEventListener("click", () =>
					chooseAlternative(editor, index),
				);
				list.append(option);
			});
			box.append(list);
		}
		if (pending.failure) {
			box.append(
				element("p", "reader-suggestion-failure", pending.failure.sentence),
			);
		}

		const bar = element("div", "reader-suggestion-bar");
		const ready = pending.alternatives.length > 0;
		if (ready)
			bar.append(
				barButton("Accept", "primary", ACCEPT_SHORTCUT, () =>
					acceptSuggestion(editor),
				),
			);
		bar.append(
			barButton("Discard", "ghost", "Escape", () => {
				discardSuggestion(editor);
				editor.commands.focus();
			}),
		);
		if (pending.status !== "reading" && (pending.failure?.retry ?? true))
			bar.append(
				barButton("Try again", "ghost", null, () => {
					pending.retry();
					editor.commands.focus();
				}),
			);
		if (pending.alternatives.length > 1)
			bar.append(
				element("span", "reader-suggestion-hint", "Up and Down choose"),
			);
		box.append(bar);
		return box;
	};
}

function noticeDom(text: string) {
	return () => {
		const notice = element("p", "reader-suggestion-notice", text);
		notice.setAttribute("contenteditable", "false");
		notice.setAttribute("role", "status");
		return notice;
	};
}

function decorations(
	editor: Editor,
	doc: PmNode,
	pending: Pending | null,
	notice: PencilState["notice"],
): DecorationSet {
	const list: Decoration[] = [];
	if (pending) {
		list.push(
			Decoration.widget(
				belowTarget(doc, pending.target),
				suggestionDom(editor, pending, doc),
				{
					// Before a page break that starts at the same place.
					side: -2,
					ignoreSelection: true,
					stopEvent: () => true,
					key: `pencil-${pending.id}-${pending.status}-${pending.alternatives.length}-${pending.chosen}`,
				},
			),
		);
	}
	if (notice) {
		list.push(
			Decoration.widget(notice.pos, noticeDom(notice.text), {
				side: -2,
				ignoreSelection: true,
				key: "pencil-notice",
			}),
		);
	}
	return DecorationSet.create(doc, list);
}

// The pending suggestion's range after `tr`, or null if the text it is for has changed.
function mapPending(pending: Pending, tr: Transaction): Pending | null {
	const from = tr.mapping.mapResult(pending.target.from, 1);
	const to = tr.mapping.mapResult(pending.target.to, -1);
	if (from.deleted || to.deleted || from.pos > to.pos) return null;
	if (!tr.doc.slice(from.pos, to.pos).eq(pending.original)) return null;
	return {
		...pending,
		target: { ...pending.target, from: from.pos, to: to.pos },
	};
}

function applyMeta(
	value: PencilState,
	meta: Meta,
): Pick<PencilState, "pending" | "notice"> {
	const { pending, notice } = value;
	switch (meta.type) {
		case "start":
			return { pending: meta.pending, notice: null };
		case "alternative": {
			if (pending?.id !== meta.id) return { pending, notice };
			const alternatives = [...pending.alternatives];
			alternatives[meta.index] = meta.elements;
			return {
				pending: { ...pending, alternatives: alternatives.filter(Boolean) },
				notice,
			};
		}
		case "finish": {
			if (pending?.id !== meta.id) return { pending, notice };
			const failed = meta.failure !== null || pending.alternatives.length === 0;
			return {
				pending: {
					...pending,
					status: failed ? "failed" : "ready",
					failure:
						meta.failure ??
						(failed
							? { sentence: "The Reader had nothing to suggest.", retry: true }
							: null),
				},
				notice,
			};
		}
		case "choose":
			return pending
				? { pending: { ...pending, chosen: meta.chosen }, notice }
				: { pending, notice };
		case "discard":
			return { pending: null, notice };
		case "clear-notice":
			return { pending, notice: null };
	}
}

function dispatchMeta(editor: Editor, meta: Meta) {
	if (editor.isDestroyed) return;
	editor.view.dispatch(editor.state.tr.setMeta(key, meta));
}

export function startSuggestion(
	editor: Editor,
	request: {
		mode: SuggestMode;
		body: SuggestRequest;
		target: PencilTarget;
		controller: AbortController;
		retry: () => void;
	},
): number {
	const id = nextId++;
	controllers.set(id, request.controller);
	const { state } = editor;
	dispatchMeta(editor, {
		type: "start",
		pending: {
			id,
			mode: request.mode,
			body: request.body,
			target: request.target,
			original: state.doc.slice(request.target.from, request.target.to),
			status: "reading",
			alternatives: [],
			chosen: 0,
			failure: null,
			retry: request.retry,
		},
	});
	return id;
}

export function addAlternative(
	editor: Editor,
	id: number,
	index: number,
	elements: ScriptElementData[],
) {
	dispatchMeta(editor, { type: "alternative", id, index, elements });
}

export function finishSuggestion(
	editor: Editor,
	id: number,
	failure: Failure | null,
) {
	controllers.delete(id);
	dispatchMeta(editor, { type: "finish", id, failure });
}

export function chooseAlternative(editor: Editor, chosen: number) {
	const pending = pendingSuggestion(editor.state);
	if (!pending || chosen < 0 || chosen >= pending.alternatives.length) return;
	dispatchMeta(editor, { type: "choose", chosen });
}

export function discardSuggestion(editor: Editor): boolean {
	if (!pendingSuggestion(editor.state)) return false;
	dispatchMeta(editor, { type: "discard" });
	return true;
}

// The Yjs undo manager behind Mod-Z, found among the editor's plugins.
function undoManager(state: EditorState): Y.UndoManager | null {
	for (const plugin of state.plugins) {
		const value = plugin.getState(state) as { undoManager?: unknown } | null;
		if (value?.undoManager instanceof Y.UndoManager) return value.undoManager;
	}
	return null;
}

function textNodes(schema: Schema, elements: ScriptElementData[]): PmNode[] {
	const runs = elements.flatMap((item) => item.content);
	return runs
		.filter((run) => run.text !== "")
		.map((run) =>
			schema.text(
				run.text,
				(["bold", "italic", "underline"] as const)
					.filter((mark) => run[mark])
					.map((mark) => schema.mark(mark)),
			),
		);
}

function blockNodes(schema: Schema, elements: ScriptElementData[]): PmNode[] {
	if (elements.length === 0) return [];
	const blocks: PmBlock[] = elementsToPm(elements).content ?? [];
	return blocks.map((block) => schema.nodeFromJSON(block));
}

// Puts the chosen alternative into the script as ordinary text, in one transaction that one
// undo takes back.
export function acceptSuggestion(editor: Editor): boolean {
	const pending = pendingSuggestion(editor.state);
	const chosen = pending?.alternatives[pending.chosen];
	if (!pending || !chosen || chosen.length === 0 || !editor.isEditable)
		return false;
	const { state } = editor;
	const { schema } = state;
	const { kind, from, to } = pending.target;
	const tr = state.tr;
	let end: number;
	if (kind === "words") {
		const nodes = textNodes(schema, chosen);
		tr.replaceWith(from, to, nodes);
		end = from + nodes.reduce((size, node) => size + node.nodeSize, 0);
	} else {
		const nodes = blockNodes(schema, chosen);
		const size = nodes.reduce((total, node) => total + node.nodeSize, 0);
		if (kind === "after") {
			tr.insert(to, nodes);
			end = to + size - 1;
		} else {
			tr.replaceWith(from, to, nodes);
			end = from + size - 1;
		}
	}
	tr.setSelection(TextSelection.near(tr.doc.resolve(end), -1));
	tr.setMeta(key, { type: "discard" } satisfies Meta);
	tr.scrollIntoView();
	const undo = undoManager(state);
	undo?.stopCapturing();
	editor.view.dispatch(tr);
	undo?.stopCapturing();
	editor.commands.focus();
	return true;
}

export function hasSuggestion(state: EditorState): boolean {
	const value = key.getState(state);
	return Boolean(value?.pending || value?.notice);
}

function handleKey(editor: Editor, event: KeyboardEvent): boolean {
	const value = key.getState(editor.state);
	if (!value) return false;
	const { pending } = value;
	if (!pending) {
		if (value.notice && event.key === "Escape") {
			dispatchMeta(editor, { type: "clear-notice" });
			return true;
		}
		return false;
	}
	if (isShortcut(event, "Escape")) return discardSuggestion(editor);
	if (isShortcut(event, ACCEPT_SHORTCUT)) {
		acceptSuggestion(editor);
		return true;
	}
	const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
	if (step === 0 || event.shiftKey || pending.alternatives.length < 2)
		return false;
	const chosen = Math.min(
		Math.max(pending.chosen + step, 0),
		pending.alternatives.length - 1,
	);
	chooseAlternative(editor, chosen);
	return true;
}

// The Reader's blue pencil on the sheet: a suggestion drawn beneath the text it is for, in
// pencil, with Accept, Discard, and Try again under it. Only ever there because the writer
// asked (see run.ts).
export const ReaderPencil = Extension.create({
	name: "readerPencil",
	// Before the script keymap, so Up, Down, Escape, and Mod-Enter reach a pending suggestion.
	priority: 300,

	addProseMirrorPlugins() {
		const editor = this.editor;
		return [
			new Plugin<PencilState>({
				key,
				state: {
					init: () => ({
						pending: null,
						notice: null,
						set: DecorationSet.empty,
					}),
					apply(tr, value, _old, state) {
						const meta = tr.getMeta(key) as Meta | undefined;
						let next: Pick<PencilState, "pending" | "notice"> = value;
						if (meta) next = applyMeta(value, meta);
						else if (tr.docChanged && value.pending) {
							const mapped = mapPending(value.pending, tr);
							next = mapped
								? { pending: mapped, notice: null }
								: {
										pending: null,
										notice: {
											pos: Math.min(
												tr.mapping.map(
													belowTarget(tr.before, value.pending.target),
												),
												state.doc.content.size,
											),
											text: CHANGED_NOTICE,
										},
									};
						} else if (tr.docChanged && value.notice) {
							next = {
								pending: null,
								notice: {
									...value.notice,
									pos: Math.min(
										tr.mapping.map(value.notice.pos),
										state.doc.content.size,
									),
								},
							};
						}
						if (
							next.pending === value.pending &&
							next.notice === value.notice &&
							!tr.docChanged
						)
							return value;
						return {
							...next,
							set: decorations(editor, state.doc, next.pending, next.notice),
						};
					},
				},
				props: {
					decorations: (state) => key.getState(state)?.set,
					handleKeyDown: (_view, event) => handleKey(editor, event),
				},
				view() {
					let noticeTimer: ReturnType<typeof setTimeout> | undefined;
					let current: number | null = null;
					return {
						update(view: EditorView, previous: EditorState) {
							const before = key.getState(previous);
							const now = key.getState(view.state);
							const id = now?.pending?.id ?? null;
							if (current !== null && current !== id) {
								controllers.get(current)?.abort();
								controllers.delete(current);
							}
							current = id;
							if (
								now?.notice &&
								now.notice !== before?.notice &&
								!before?.notice
							) {
								clearTimeout(noticeTimer);
								noticeTimer = setTimeout(
									() => dispatchMeta(editor, { type: "clear-notice" }),
									NOTICE_MS,
								);
							}
						},
						destroy() {
							clearTimeout(noticeTimer);
							if (current !== null) controllers.get(current)?.abort();
						},
					};
				},
			}),
		];
	},
});
