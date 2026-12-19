import { type Editor, Extension } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { PagePlan } from "./pagination";

interface Breaks {
	set: DecorationSet;
	lastFill: number;
}

const key = new PluginKey<Breaks>("pageDecorations");

export const EMPTY_SCRIPT_HINT =
	"Type INT. or EXT. to start a scene. Tab changes the element; Enter starts the next one.";

function pageBreak(page: number, fill: number) {
	return () => {
		const dom = document.createElement("div");
		dom.className = "page-break";
		dom.setAttribute("contenteditable", "false");
		dom.setAttribute("role", "separator");
		dom.setAttribute("aria-label", `Page ${page}`);
		dom.style.setProperty("--fill", String(fill));
		const number = document.createElement("span");
		number.className = "page-break-number";
		number.setAttribute("aria-hidden", "true");
		number.textContent = `${page}.`;
		dom.append(number);
		return dom;
	};
}

function breakSet(doc: PmNode, plan: PagePlan): DecorationSet {
	const decorations: Decoration[] = [];
	let index = 0;
	let pos = 0;
	for (const { elementIndex, page, fill } of plan.breaks) {
		if (elementIndex >= doc.childCount) break;
		for (; index < elementIndex; index++) pos += doc.child(index).nodeSize;
		decorations.push(
			Decoration.widget(pos, pageBreak(page, fill), {
				side: -1,
				ignoreSelection: true,
				key: `page-${page}-${fill}`,
			}),
		);
	}
	return DecorationSet.create(doc, decorations);
}

// Shows a plan from planPages() on the sheet. Plans are made off the typing path (see
// PageEditor), so this only places what it is given.
export function setPagePlan(editor: Editor, plan: PagePlan) {
	if (editor.isDestroyed) return;
	editor.view.dispatch(editor.state.tr.setMeta(key, plan));
}

// Page breaks with page numbers, the empty-script hint, and the room left on the last sheet.
// None of it is in the document, so it is never saved, exported, or sent to anyone else.
export const PageDecorations = Extension.create({
	name: "pageDecorations",

	addProseMirrorPlugins() {
		const editor = this.editor;
		return [
			new Plugin<Breaks>({
				key,
				state: {
					init: () => ({ set: DecorationSet.empty, lastFill: 0 }),
					apply(tr, value, _old, state) {
						const plan = tr.getMeta(key) as PagePlan | undefined;
						if (plan) {
							return {
								set: breakSet(state.doc, plan),
								lastFill: plan.lastFill,
							};
						}
						if (!tr.docChanged) return value;
						return { ...value, set: value.set.map(tr.mapping, tr.doc) };
					},
				},
				props: {
					decorations(state) {
						const breaks = key.getState(state)?.set ?? DecorationSet.empty;
						const { doc } = state;
						const first = doc.firstChild;
						if (
							!editor.isEditable ||
							doc.childCount !== 1 ||
							!first ||
							first.content.size > 0
						) {
							return breaks;
						}
						return breaks.add(doc, [
							Decoration.node(0, first.nodeSize, {
								class: "script-hint",
								"data-hint": EMPTY_SCRIPT_HINT,
							}),
						]);
					},
					attributes(state) {
						return {
							style: `--last-fill:${key.getState(state)?.lastFill ?? 0}`,
						};
					},
				},
			}),
		];
	},
});
