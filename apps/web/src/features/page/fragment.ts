import type { PmBlock, PmDoc, PmInline, PmMark } from "@scene/script";
import * as Y from "yjs";

// The script as the editor's sync stores it, read and written without an editor, for screens
// that do not show the Page (export and import from the Desk). Blocks are elements named after
// their node type; text carries one attribute per mark, sometimes with a hash suffix.

const HASHED_MARK = /^(.*)--[a-zA-Z0-9+/=]{8}$/;

function inlineOf(text: Y.XmlText): PmInline[] {
	return (text.toDelta() as { insert: unknown; attributes?: object }[])
		.filter(
			(op): op is { insert: string; attributes?: object } =>
				typeof op.insert === "string",
		)
		.map((op) => {
			const node: PmInline = { type: "text", text: op.insert };
			const marks: PmMark[] = Object.entries(op.attributes ?? {}).map(
				([name, attrs]) => {
					const mark: PmMark = { type: HASHED_MARK.exec(name)?.[1] ?? name };
					if (attrs && Object.keys(attrs).length > 0) mark.attrs = attrs;
					return mark;
				},
			);
			if (marks.length > 0) node.marks = marks;
			return node;
		});
}

export function fragmentToPm(fragment: Y.XmlFragment): PmDoc {
	const content: PmBlock[] = [];
	for (const child of fragment.toArray()) {
		if (!(child instanceof Y.XmlElement)) continue;
		const block: PmBlock = { type: child.nodeName };
		const inline = child
			.toArray()
			.flatMap((part) => (part instanceof Y.XmlText ? inlineOf(part) : []));
		if (inline.length > 0) block.content = inline;
		content.push(block);
	}
	return { type: "doc", content };
}

function blockToY(block: PmBlock): Y.XmlElement {
	const element = new Y.XmlElement(block.type);
	if (block.content?.length) {
		const text = new Y.XmlText();
		text.applyDelta(
			block.content.map((node) => ({
				insert: node.text ?? "",
				attributes: Object.fromEntries(
					(node.marks ?? []).map((mark) => [mark.type, mark.attrs ?? {}]),
				),
			})),
		);
		element.insert(0, [text]);
	}
	return element;
}

export function replaceFragment(fragment: Y.XmlFragment, doc: PmDoc) {
	const apply = () => {
		fragment.delete(0, fragment.length);
		fragment.insert(0, (doc.content ?? []).map(blockToY));
	};
	if (fragment.doc) fragment.doc.transact(apply);
	else apply();
}
