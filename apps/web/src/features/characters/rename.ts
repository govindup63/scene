import { normalizeCharacterName } from "@scene/script";
import * as Y from "yjs";

type DeltaOp = { insert?: unknown; attributes?: Record<string, unknown> };

// Where the name sits in a cue such as "@Arjun (V.O.) ^": after a leading "@", before the first
// extension or the dual-dialogue caret.
function nameSpan(text: string): { start: number; end: number } {
	const start = /^\s*@?\s*/.exec(text)?.[0].length ?? 0;
	const paren = text.indexOf("(", start);
	let end = paren === -1 ? text.length : paren;
	while (end > start && /[\s^]/.test(text[end - 1] ?? "")) end--;
	return { start, end };
}

function attributesAt(
	delta: DeltaOp[],
	index: number,
): Record<string, unknown> {
	let offset = 0;
	for (const op of delta) {
		if (typeof op.insert !== "string") continue;
		offset += op.insert.length;
		if (index < offset) return op.attributes ?? {};
	}
	return {};
}

function cueText(element: Y.XmlElement): Y.XmlText | null {
	if (element.length !== 1) return null;
	const child = element.get(0);
	return child instanceof Y.XmlText ? child : null;
}

// Rewrites every character cue in the script whose name is `from` so it reads `to`, keeping
// extensions and formatting. All cues change in one transaction. Returns how many changed.
export function renameInScript(
	fragment: Y.XmlFragment,
	from: string,
	to: string,
): number {
	const key = normalizeCharacterName(from);
	const name = to.trim().replace(/\s+/g, " ");
	let count = 0;
	const rewrite = () => {
		for (const node of fragment.toArray()) {
			if (!(node instanceof Y.XmlElement) || node.nodeName !== "character")
				continue;
			const ytext = cueText(node);
			if (!ytext) continue;
			const delta = ytext.toDelta() as DeltaOp[];
			const text = delta
				.map((op) => (typeof op.insert === "string" ? op.insert : ""))
				.join("");
			if (normalizeCharacterName(text) !== key) continue;
			const { start, end } = nameSpan(text);
			const current = text.slice(start, end);
			const shouting =
				current === current.toUpperCase() && current !== current.toLowerCase();
			const replacement = shouting ? name.toUpperCase() : name;
			if (replacement === current) continue;
			ytext.insert(start, replacement, attributesAt(delta, start));
			ytext.delete(start + replacement.length, end - start);
			count++;
		}
	};
	if (fragment.doc) fragment.doc.transact(rewrite);
	else rewrite();
	return count;
}
