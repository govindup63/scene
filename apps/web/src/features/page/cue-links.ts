import { normalizeCharacterName } from "@scene/script";
import { type Editor, Extension } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { type EditorState, Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { NODE_NAMES } from "./schema";

export interface CueLink {
	// The character's name as cues are normalised.
	name: string;
	characterId: string;
	boardId: string;
}

const isMac =
	typeof navigator !== "undefined" &&
	/Mac|iP(hone|[oa]d)/.test(navigator.platform);

const cueLinksKey = new PluginKey<DecorationSet>("cueLinks");

declare module "@tiptap/core" {
	interface Storage {
		cueLinks: {
			links: Map<string, CueLink>;
			open: (link: CueLink) => void;
		};
	}
}

function linkFor(editor: Editor, node: PmNode | null | undefined) {
	if (node?.type.name !== NODE_NAMES.character) return null;
	return (
		editor.storage.cueLinks.links.get(
			normalizeCharacterName(node.textContent),
		) ?? null
	);
}

function decorations(editor: Editor, state: EditorState): DecorationSet {
	const found: Decoration[] = [];
	const mod = isMac ? "⌘" : "Ctrl";
	state.doc.forEach((node, offset) => {
		const link = linkFor(editor, node);
		if (!link) return;
		found.push(
			Decoration.node(offset, offset + node.nodeSize, {
				class: "cue-link",
				title: `${mod}-click or ${mod}+Enter to open ${link.name} on the Desk`,
			}),
		);
	});
	return DecorationSet.create(state.doc, found);
}

export function setCueLinks(
	editor: Editor,
	links: CueLink[],
	open: (link: CueLink) => void,
) {
	editor.storage.cueLinks.links = new Map(links.map((l) => [l.name, l]));
	editor.storage.cueLinks.open = open;
	if (editor.isDestroyed) return;
	editor.view.dispatch(editor.state.tr.setMeta(cueLinksKey, true));
}

// Character cues that match a character on the Desk lead there: Mod-click on the cue, or
// Mod-Enter with the cursor in it.
export const CueLinks = Extension.create<
	Record<string, never>,
	{ links: Map<string, CueLink>; open: (link: CueLink) => void }
>({
	name: "cueLinks",
	priority: 400,

	addStorage() {
		return { links: new Map(), open: () => {} };
	},

	addKeyboardShortcuts() {
		return {
			"Mod-Enter": () => {
				const link = linkFor(
					this.editor,
					this.editor.state.selection.$from.parent,
				);
				if (!link) return false;
				this.storage.open(link);
				return true;
			},
		};
	},

	addProseMirrorPlugins() {
		const editor = this.editor;
		return [
			new Plugin<DecorationSet>({
				key: cueLinksKey,
				state: {
					init: (_config, state) => decorations(editor, state),
					apply: (tr, value, _old, state) =>
						tr.docChanged || tr.getMeta(cueLinksKey)
							? decorations(editor, state)
							: value,
				},
				props: {
					decorations: (state) => cueLinksKey.getState(state),
					handleClick(view, pos, event) {
						if (!(isMac ? event.metaKey : event.ctrlKey)) return false;
						const link = linkFor(editor, view.state.doc.resolve(pos).parent);
						if (!link) return false;
						editor.storage.cueLinks.open(link);
						return true;
					},
				},
			}),
		];
	},
});
