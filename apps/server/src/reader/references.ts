import type { ReaderRef } from "@scene/shared";
import type * as Y from "yjs";
import { anchorFor, type Reading, scriptChip } from "./reading";

export type Piece =
	{ type: "text"; delta: string } | { type: "ref"; ref: ReaderRef };

const LABEL_GROUP = /\[\s*([eb]\d+(?:\s*,\s*[eb]\d+)*)\s*\]/gi;
// What the end of the text may look like while a label is still arriving.
const UNFINISHED = /\[\s*(?:[eb]\d*(?:\s*,\s*(?:[eb]\d*)?)*)?$/i;

export function refResolver(
	reading: Reading,
	doc: Y.Doc,
): (label: string) => ReaderRef | null {
	return (label) => {
		const target = reading.labels.get(label.toLowerCase());
		if (!target) return null;
		if (target.kind === "board") {
			const { boardId, itemId, label: chip } = target;
			return { kind: "board", boardId, itemId, label: chip };
		}
		return {
			kind: "script",
			anchor: anchorFor(doc, target.line.index),
			sceneNumber: target.line.sceneNumber,
			label: scriptChip(target.line),
			quote: target.line.text,
		};
	};
}

// Replaces `[e12]` and `[b3]` labels in streamed text with references. A label the reading does
// not have is dropped, so the model cannot point anywhere the writer cannot follow.
export function createRefParser(resolve: (label: string) => ReaderRef | null) {
	let buffer = "";

	function drain(final: boolean): Piece[] {
		const out: Piece[] = [];
		let last = 0;
		const text = (value: string) => {
			if (value) out.push({ type: "text", delta: value });
		};
		for (const match of buffer.matchAll(LABEL_GROUP)) {
			text(buffer.slice(last, match.index));
			for (const label of (match[1] ?? "").split(/\s*,\s*/)) {
				const ref = resolve(label);
				if (ref) out.push({ type: "ref", ref });
			}
			last = (match.index ?? 0) + match[0].length;
		}
		const rest = buffer.slice(last);
		const unfinished = final ? null : UNFINISHED.exec(rest);
		const hold =
			unfinished && rest.length - unfinished.index < 40
				? unfinished.index
				: rest.length;
		text(rest.slice(0, hold));
		buffer = rest.slice(hold);
		return out;
	}

	return {
		push(delta: string): Piece[] {
			buffer += delta;
			return drain(false);
		},
		end(): Piece[] {
			return drain(true);
		},
	};
}
