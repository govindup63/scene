import { readerRef } from "@scene/shared";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
	anchorFor,
	buildReading,
	elementIndexAt,
	scriptElements,
} from "../src/reader/reading";
import { createRefParser, refResolver } from "../src/reader/references";
import { block, SAMPLE } from "./reader-helpers";

function sampleDoc(): Y.Doc {
	const doc = new Y.Doc();
	doc.getXmlFragment("content").insert(
		0,
		SAMPLE.map(([type, text]) => block(type, text)),
	);
	return doc;
}

function readingOf(doc: Y.Doc) {
	return buildReading({
		title: "Monsoon",
		format: "film",
		elements: scriptElements(doc),
		boards: [],
		characters: [],
		focus: null,
		budgetTokens: 100000,
		includeBoards: false,
	});
}

describe("the label parser", () => {
	it("turns known labels into references in place, even when split across pieces", () => {
		const doc = sampleDoc();
		const reading = readingOf(doc);
		const parser = createRefParser(refResolver(reading, doc));
		const pieces = [
			"The key is in [e",
			"2] and Meera asks a",
			"bout it [e4",
			"].",
		];
		const out = [
			...pieces.flatMap((piece) => parser.push(piece)),
			...parser.end(),
		];
		const text = out.map((o) => (o.type === "text" ? o.delta : "|")).join("");
		expect(text).toBe("The key is in | and Meera asks about it |.");
		const refs = out.flatMap((o) => (o.type === "ref" ? [o.ref] : []));
		expect(refs.map((ref) => ref.label)).toEqual(["Sc. 1", "Sc. 1, MEERA"]);
		for (const ref of refs) expect(readerRef.safeParse(ref).success).toBe(true);
		expect(refs[0]).toMatchObject({ kind: "script", sceneNumber: 1 });
	});

	it("drops labels the reading does not have, and keeps text that only looks like one", () => {
		const doc = sampleDoc();
		const parser = createRefParser(refResolver(readingOf(doc), doc));
		const out = [
			...parser.push("See [e999] and [b4] and [e3, e4]. A [note] stays. [e"),
			...parser.end(),
		];
		const text = out.map((o) => (o.type === "text" ? o.delta : "|")).join("");
		expect(text).toBe("See  and  and ||. A [note] stays. [e");
	});
});

describe("anchors", () => {
	it("stay on their element through edits elsewhere", () => {
		const doc = sampleDoc();
		const anchor = anchorFor(doc, 9);
		const fragment = doc.getXmlFragment("content");
		fragment.insert(0, [block("action", "A new opening.")]);
		fragment.delete(3, 1);
		const target = fragment.get(9) as Y.XmlElement;
		(target.get(0) as Y.XmlText).insert(0, "(very) ");
		fragment.insert(5, [
			block("action", "More."),
			block("action", "Even more."),
		]);
		const index = elementIndexAt(doc, anchor) as number;
		expect((fragment.get(index) as Y.XmlElement).toString()).toContain(
			"(very) (quietly)",
		);
	});

	it("survive a round trip through another copy of the document", () => {
		const doc = sampleDoc();
		const anchor = JSON.parse(JSON.stringify(anchorFor(doc, 3)));
		const copy = new Y.Doc();
		Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc));
		copy.getXmlFragment("content").insert(0, [block("action", "Before.")]);
		expect(elementIndexAt(copy, anchor)).toBe(4);
	});

	it("resolve an anchor inside an element's text to that element", () => {
		const doc = sampleDoc();
		const text = (doc.getXmlFragment("content").get(3) as Y.XmlElement).get(
			0,
		) as Y.XmlText;
		const inside = Y.relativePositionToJSON(
			Y.createRelativePositionFromTypeIndex(text, 5),
		);
		expect(elementIndexAt(doc, inside)).toBe(3);
	});
});
