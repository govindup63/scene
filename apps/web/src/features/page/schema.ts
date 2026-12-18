import type { ElementType } from "@scene/script";
import { type Extensions, Mark, Node } from "@tiptap/core";
import type { NodeType, Schema } from "@tiptap/pm/model";

export const NODE_NAMES: Record<ElementType, string> = {
	scene_heading: "sceneHeading",
	action: "action",
	character: "character",
	dialogue: "dialogue",
	parenthetical: "parenthetical",
	transition: "transition",
	shot: "shot",
};

const ELEMENT_BY_NODE = new Map<string, ElementType>(
	Object.entries(NODE_NAMES).map(([type, name]) => [name, type as ElementType]),
);

export function elementTypeOf(nodeName: string): ElementType | null {
	return ELEMENT_BY_NODE.get(nodeName) ?? null;
}

export function elementNodeType(schema: Schema, type: ElementType): NodeType {
	const nodeType = schema.nodes[NODE_NAMES[type]];
	if (!nodeType) throw new Error(`The script schema has no ${type} node`);
	return nodeType;
}

export const ELEMENT_LABELS: Record<ElementType, string> = {
	scene_heading: "Scene heading",
	action: "Action",
	character: "Character",
	dialogue: "Dialogue",
	parenthetical: "Parenthetical",
	transition: "Transition",
	shot: "Shot",
};

const ScriptDocument = Node.create({
	name: "doc",
	topNode: true,
	content: "block+",
});

const Text = Node.create({
	name: "text",
	group: "inline",
});

function elementNode(type: ElementType) {
	return Node.create({
		name: NODE_NAMES[type],
		group: "block",
		content: "text*",
		marks: "_",
		defining: true,
		parseHTML() {
			return [{ tag: `p[data-element="${type}"]` }];
		},
		renderHTML() {
			return ["p", { "data-element": type }, 0];
		},
	});
}

const Bold = Mark.create({
	name: "bold",
	parseHTML() {
		return [{ tag: "strong" }];
	},
	renderHTML() {
		return ["strong", 0];
	},
	addKeyboardShortcuts() {
		return { "Mod-b": () => this.editor.commands.toggleMark(this.name) };
	},
});

const Italic = Mark.create({
	name: "italic",
	parseHTML() {
		return [{ tag: "em" }];
	},
	renderHTML() {
		return ["em", 0];
	},
	addKeyboardShortcuts() {
		return { "Mod-i": () => this.editor.commands.toggleMark(this.name) };
	},
});

const Underline = Mark.create({
	name: "underline",
	parseHTML() {
		return [{ tag: "u" }];
	},
	renderHTML() {
		return ["u", 0];
	},
	addKeyboardShortcuts() {
		return { "Mod-u": () => this.editor.commands.toggleMark(this.name) };
	},
});

export const scriptSchemaExtensions: Extensions = [
	ScriptDocument,
	Text,
	// Action first so it is the default block for new and empty documents.
	elementNode("action"),
	elementNode("scene_heading"),
	elementNode("character"),
	elementNode("dialogue"),
	elementNode("parenthetical"),
	elementNode("transition"),
	elementNode("shot"),
	Bold,
	Italic,
	Underline,
];
