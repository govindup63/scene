import type { ScriptElementData, SuggestRequest } from "@scene/shared";
import { waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { resolveAnchor } from "../src/features/reader/ask/references";
import { askForSuggestion, tryAgain } from "../src/features/reader/pencil/run";
import {
	acceptSuggestion,
	discardSuggestion,
	pendingSuggestion,
	ReaderPencil,
	suggestionNotice,
} from "../src/features/reader/pencil/suggestion";
import {
	continueTarget,
	pencilTarget,
	suggestRange,
} from "../src/features/reader/pencil/target";
import { press, summary, type } from "./page-helpers";
import {
	doneEvent,
	type LiveStream,
	liveStream,
	readEvent,
} from "./reader-helpers";
import { boundEditor, linkedDocs, scriptDoc } from "./reader-notes-helpers";

// The script in reader-notes-helpers:
// 0 action "Rain on the roof."      1 sceneHeading "INT. KITCHEN - NIGHT"
// 2 action "Meera opens the drawer." 3 character "MEERA"
// 4 dialogue "The key is gone."     5 sceneHeading "EXT. STREET - DAY"
// 6 action "Ravi runs."

const editors: Editor[] = [];
afterEach(() => {
	for (const editor of editors.splice(0)) {
		editor.view.dom.remove();
		editor.destroy();
	}
});

function pencilled(doc: Y.Doc = scriptDoc()): Editor {
	const editor = boundEditor(doc, [ReaderPencil]);
	editors.push(editor);
	return editor;
}

// The document position of `offset` characters into element `index`.
function at(editor: Editor, index: number, offset = 0): number {
	let pos = 0;
	for (let i = 0; i < index; i++) pos += editor.state.doc.child(i).nodeSize;
	return pos + 1 + offset;
}

function select(editor: Editor, from: number, to = from) {
	editor.view.dispatch(
		editor.state.tr.setSelection(
			TextSelection.create(editor.state.doc, from, to),
		),
	);
}

function dialogue(text: string): ScriptElementData {
	return { type: "dialogue", content: [{ text }] };
}

// Answers each POST .../reader/suggest with a live stream the test writes to.
function suggesting() {
	const calls: { body: SuggestRequest; stream: LiveStream }[] = [];
	vi.stubGlobal(
		"fetch",
		vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
			const stream = liveStream();
			calls.push({ body: JSON.parse(String(init?.body)), stream });
			return new Response(stream.body, {
				headers: { "content-type": "text/event-stream" },
			});
		}),
	);
	return calls;
}

function suggestion(editor: Editor): HTMLElement | null {
	return editor.view.dom.querySelector<HTMLElement>(".reader-suggestion");
}

// Where an anchor points, read the way the server reads it.
function resolved(doc: Y.Doc, anchor: SuggestRequest["from"]["anchor"]) {
	const absolute = Y.createAbsolutePositionFromRelativePosition(
		Y.createRelativePositionFromJSON(anchor),
		doc,
	);
	const fragment = doc.getXmlFragment("content");
	if (!absolute) return null;
	if (absolute.type === fragment) return { element: absolute.index };
	const element = absolute.type.parent as Y.XmlElement;
	return {
		element: fragment.toArray().indexOf(element),
		offset: absolute.index,
	};
}

describe("what Mod-J works on", () => {
	it("is the whole line when the cursor is in a line with text", () => {
		const editor = pencilled();
		select(editor, at(editor, 4, 3));
		expect(pencilTarget(editor.state)).toEqual({
			kind: "elements",
			from: at(editor, 4) - 1,
			to: at(editor, 5) - 1,
		});
	});

	it("is nothing when the cursor is in an empty line, so Mod-J asks instead", () => {
		const editor = pencilled();
		editor.commands.insertContentAt(at(editor, 6, 10) + 1, {
			type: "action",
		});
		select(editor, at(editor, 7));
		expect(editor.state.selection.$from.parent.content.size).toBe(0);
		expect(pencilTarget(editor.state)).toBeNull();
	});

	it("is the selected words when they are part of one line", () => {
		const editor = pencilled();
		select(editor, at(editor, 4, 4), at(editor, 4, 7));
		expect(pencilTarget(editor.state)).toEqual({
			kind: "words",
			from: at(editor, 4, 4),
			to: at(editor, 4, 7),
		});
	});

	it("is the whole line when all of its text is selected", () => {
		const editor = pencilled();
		select(editor, at(editor, 4), at(editor, 4, 16));
		expect(pencilTarget(editor.state)).toMatchObject({ kind: "elements" });
	});

	it("is every line touched when the selection crosses lines", () => {
		const editor = pencilled();
		select(editor, at(editor, 2, 6), at(editor, 4, 3));
		expect(pencilTarget(editor.state)).toEqual({
			kind: "elements",
			from: at(editor, 2) - 1,
			to: at(editor, 5) - 1,
		});
	});

	it("continues after the line holding the end of the selection", () => {
		const editor = pencilled();
		select(editor, at(editor, 4, 16));
		expect(continueTarget(editor.state)).toEqual({
			kind: "after",
			from: at(editor, 4) - 1,
			to: at(editor, 5) - 1,
		});
	});
});

describe("the request", () => {
	it("points into the line's text for part of a line, as the server reads it", () => {
		const doc = scriptDoc();
		const editor = pencilled(doc);
		select(editor, at(editor, 4, 4), at(editor, 4, 7));
		const target = pencilTarget(editor.state);
		if (!target) throw new Error("no target");
		const range = suggestRange(doc, editor.state, target);
		expect(resolved(doc, range.from.anchor)).toEqual({ element: 4, offset: 4 });
		expect(resolved(doc, range.to.anchor)).toEqual({ element: 4, offset: 7 });
	});

	it("points at the first and last whole lines otherwise", () => {
		const doc = scriptDoc();
		const editor = pencilled(doc);
		select(editor, at(editor, 2, 6), at(editor, 4, 3));
		const target = pencilTarget(editor.state);
		if (!target) throw new Error("no target");
		const range = suggestRange(doc, editor.state, target);
		expect(resolved(doc, range.from.anchor)).toEqual({ element: 2 });
		expect(resolved(doc, range.to.anchor)).toEqual({ element: 4 });
	});

	it("sends the mode, instruction, and range, and nothing is suggested unasked", async () => {
		const doc = scriptDoc();
		const editor = pencilled(doc);
		const calls = suggesting();
		select(editor, at(editor, 4, 2));
		type(editor, "x");
		expect(calls).toHaveLength(0);
		expect(suggestion(editor)).toBeNull();
		const target = pencilTarget(editor.state);
		if (!target) throw new Error("no target");
		askForSuggestion(editor, doc, "p1", {
			mode: "rewrite",
			instruction: "angrier",
			target,
		});
		await waitFor(() => expect(calls).toHaveLength(1));
		expect(calls[0]?.body).toMatchObject({
			mode: "rewrite",
			instruction: "angrier",
			from: { anchor: expect.any(Object) },
			to: { anchor: expect.any(Object) },
		});
	});
});

// Asks for alternatives to the dialogue line and answers with `alternatives`.
async function alternativesFor(
	editor: Editor,
	doc: Y.Doc,
	alternatives: ScriptElementData[][],
) {
	const calls = suggesting();
	select(editor, at(editor, 4, 2));
	const target = pencilTarget(editor.state);
	if (!target) throw new Error("no target");
	askForSuggestion(editor, doc, "p1", { mode: "alternatives", target });
	await waitFor(() => expect(calls).toHaveLength(1));
	const call = calls[0];
	if (!call) throw new Error("no request");
	call.stream.send(readEvent);
	alternatives.forEach((elements, index) => {
		call.stream.send({ type: "suggestion", index, elements });
	});
	call.stream.send(doneEvent);
	await waitFor(() =>
		expect(pendingSuggestion(editor.state)?.status).toBe("ready"),
	);
	return calls;
}

describe("a pending suggestion", () => {
	it("shows Reading where the suggestion will be, until it arrives", async () => {
		const doc = scriptDoc();
		const editor = pencilled(doc);
		const calls = suggesting();
		select(editor, at(editor, 4, 2));
		const target = pencilTarget(editor.state);
		if (!target) throw new Error("no target");
		askForSuggestion(editor, doc, "p1", { mode: "alternatives", target });
		const box = suggestion(editor);
		expect(box).not.toBeNull();
		// Beneath the line it is for.
		expect(box?.previousElementSibling?.textContent).toBe("The key is gone.");
		expect(pendingSuggestion(editor.state)?.status).toBe("reading");
		await waitFor(() => expect(calls).toHaveLength(1));
	});

	it("is drawn beneath its line as script elements, and is not in the document", async () => {
		const [doc, other] = linkedDocs();
		const editor = pencilled(doc);
		const before = editor.getJSON();
		const theirs = Y.encodeStateAsUpdate(other);
		await alternativesFor(editor, doc, [
			[dialogue("It's gone.")],
			[dialogue("Someone took it.")],
			[dialogue("No key.")],
		]);
		const box = suggestion(editor);
		const lines = [
			...(box?.querySelectorAll<HTMLElement>("p[data-element]") ?? []),
		];
		expect(lines.map((line) => line.textContent)).toEqual([
			"It's gone.",
			"Someone took it.",
			"No key.",
		]);
		expect(lines[0]?.dataset.element).toBe("dialogue");
		expect(box?.getAttribute("contenteditable")).toBe("false");
		// Nothing changed in the document here or for anyone else.
		expect(editor.getJSON()).toEqual(before);
		expect(Y.encodeStateAsUpdate(other)).toEqual(theirs);
		expect(doc.getXmlFragment("content").toString()).not.toContain('gone."');
		expect(doc.getXmlFragment("content").toString()).not.toContain(
			"Someone took it.",
		);
	});

	it("chooses with Up and Down, and accepts with Mod-Enter as one edit that one undo takes back", async () => {
		const doc = scriptDoc();
		const editor = pencilled(doc);
		await alternativesFor(editor, doc, [
			[dialogue("It's gone.")],
			[dialogue("Someone took it.")],
			[dialogue("No key.")],
		]);
		expect(pendingSuggestion(editor.state)?.chosen).toBe(0);
		expect(press(editor, "ArrowDown")).toBe(true);
		expect(press(editor, "ArrowDown")).toBe(true);
		expect(press(editor, "ArrowUp")).toBe(true);
		expect(pendingSuggestion(editor.state)?.chosen).toBe(1);
		expect(
			suggestion(editor)?.querySelector("[aria-selected='true']")?.textContent,
		).toBe("Someone took it.");
		expect(press(editor, "Enter", { mod: true })).toBe(true);
		expect(summary(editor)[4]).toBe("dialogue:Someone took it.");
		expect(summary(editor)).toHaveLength(7);
		expect(suggestion(editor)).toBeNull();
		expect(pendingSuggestion(editor.state)).toBeNull();
		// And it is in the shared document, as ink.
		expect(doc.getXmlFragment("content").toString()).toContain(
			"Someone took it.",
		);
		editor.commands.undo();
		expect(summary(editor)[4]).toBe("dialogue:The key is gone.");
		expect(summary(editor)).toHaveLength(7);
	});

	it("leaves everything as it was when discarded with Escape", async () => {
		const doc = scriptDoc();
		const editor = pencilled(doc);
		const before = summary(editor);
		const calls = await alternativesFor(editor, doc, [
			[dialogue("It's gone.")],
		]);
		expect(press(editor, "Escape")).toBe(true);
		expect(suggestion(editor)).toBeNull();
		expect(summary(editor)).toEqual(before);
		expect(calls).toHaveLength(1);
		// With nothing pending, Escape and the arrows are the editor's again.
		expect(press(editor, "Escape")).toBe(false);
		expect(press(editor, "ArrowDown")).toBe(false);
	});

	it("stops the request when discarded while the Reader is still reading", async () => {
		const doc = scriptDoc();
		const editor = pencilled(doc);
		const calls = suggesting();
		select(editor, at(editor, 4, 2));
		const target = pencilTarget(editor.state);
		if (!target) throw new Error("no target");
		askForSuggestion(editor, doc, "p1", { mode: "alternatives", target });
		await waitFor(() => expect(calls).toHaveLength(1));
		const signal = vi.mocked(fetch).mock.calls[0]?.[1]?.signal;
		expect(discardSuggestion(editor)).toBe(true);
		expect(signal?.aborted).toBe(true);
		expect(suggestion(editor)).toBeNull();
	});

	it("is discarded, with a quiet line saying why, when its text changes here", async () => {
		const doc = scriptDoc();
		const editor = pencilled(doc);
		await alternativesFor(editor, doc, [[dialogue("It's gone.")]]);
		select(editor, at(editor, 4, 3));
		type(editor, "x");
		expect(pendingSuggestion(editor.state)).toBeNull();
		expect(suggestionNotice(editor.state)).toBe(
			"The text changed, so the suggestion was put away.",
		);
		expect(editor.view.dom.textContent).toContain(
			"The text changed, so the suggestion was put away.",
		);
		expect(summary(editor)[4]).toBe("dialogue:Thex key is gone.");
	});

	it("is discarded when a collaborator changes its text, and kept when they change another line", async () => {
		const [doc, other] = linkedDocs();
		const editor = pencilled(doc);
		await alternativesFor(editor, doc, [[dialogue("It's gone.")]]);
		const content = other.getXmlFragment("content");
		((content.get(6) as Y.XmlElement).get(0) as Y.XmlText).insert(0, "Now ");
		expect(pendingSuggestion(editor.state)?.status).toBe("ready");
		((content.get(4) as Y.XmlElement).get(0) as Y.XmlText).insert(0, "Oh. ");
		await waitFor(() => expect(pendingSuggestion(editor.state)).toBeNull());
		expect(suggestionNotice(editor.state)).not.toBeNull();
	});

	it("tries again with the same request", async () => {
		const doc = scriptDoc();
		const editor = pencilled(doc);
		const calls = await alternativesFor(editor, doc, [[dialogue("Gone.")]]);
		tryAgain(editor, doc, "p1");
		await waitFor(() => expect(calls).toHaveLength(2));
		expect(calls[1]?.body).toEqual(calls[0]?.body);
		expect(pendingSuggestion(editor.state)?.status).toBe("reading");
	});

	it("says what went wrong in one sentence", async () => {
		const doc = scriptDoc();
		const editor = pencilled(doc);
		const calls = suggesting();
		select(editor, at(editor, 4, 2));
		const target = pencilTarget(editor.state);
		if (!target) throw new Error("no target");
		askForSuggestion(editor, doc, "p1", { mode: "alternatives", target });
		await waitFor(() => expect(calls).toHaveLength(1));
		calls[0]?.stream.send({
			type: "error",
			code: "reader_declined",
			message: "The Reader declined to answer that.",
		});
		await waitFor(() =>
			expect(pendingSuggestion(editor.state)?.status).toBe("failed"),
		);
		expect(pendingSuggestion(editor.state)?.failure?.sentence).toBe(
			"The Reader declined to answer that.",
		);
	});
});

describe("accepting", () => {
	it("keeps the line itself when one line becomes one line, so notes on it stay", async () => {
		const doc = scriptDoc();
		const editor = pencilled(doc);
		const anchor = Y.relativePositionToJSON(
			Y.createRelativePositionFromTypeIndex(doc.getXmlFragment("content"), 4),
		) as SuggestRequest["from"]["anchor"];
		await alternativesFor(editor, doc, [[dialogue("Someone took it.")]]);
		acceptSuggestion(editor);
		expect(summary(editor)[4]).toBe("dialogue:Someone took it.");
		expect(resolveAnchor(doc, anchor)).toBe(4);
	});

	it("replaces only the selected words, with the suggestion's marks", async () => {
		const doc = scriptDoc();
		const editor = pencilled(doc);
		const calls = suggesting();
		select(editor, at(editor, 4, 4), at(editor, 4, 7));
		const target = pencilTarget(editor.state);
		if (!target) throw new Error("no target");
		askForSuggestion(editor, doc, "p1", { mode: "alternatives", target });
		await waitFor(() => expect(calls).toHaveLength(1));
		calls[0]?.stream.send({
			type: "suggestion",
			index: 0,
			elements: [
				{ type: "dialogue", content: [{ text: "door", italic: true }] },
			],
		});
		calls[0]?.stream.send(doneEvent);
		await waitFor(() =>
			expect(pendingSuggestion(editor.state)?.status).toBe("ready"),
		);
		expect(acceptSuggestion(editor)).toBe(true);
		expect(summary(editor)[4]).toBe("dialogue:The door is gone.");
		const json = editor.getJSON().content?.[4]?.content;
		expect(json?.[1]).toEqual({
			type: "text",
			text: "door",
			marks: [{ type: "italic" }],
		});
		editor.commands.undo();
		expect(summary(editor)[4]).toBe("dialogue:The key is gone.");
	});

	it("replaces every line of a selection across lines, taking the suggestion's element types", async () => {
		const doc = scriptDoc();
		const editor = pencilled(doc);
		const calls = suggesting();
		select(editor, at(editor, 2, 6), at(editor, 4, 3));
		const target = pencilTarget(editor.state);
		if (!target) throw new Error("no target");
		askForSuggestion(editor, doc, "p1", {
			mode: "rewrite",
			instruction: "shorter",
			target,
		});
		await waitFor(() => expect(calls).toHaveLength(1));
		calls[0]?.stream.send({
			type: "suggestion",
			index: 0,
			elements: [
				{ type: "action", content: [{ text: "The drawer is empty." }] },
				{ type: "transition", content: [{ text: "CUT TO:" }] },
			],
		});
		calls[0]?.stream.send(doneEvent);
		await waitFor(() =>
			expect(pendingSuggestion(editor.state)?.status).toBe("ready"),
		);
		acceptSuggestion(editor);
		expect(summary(editor)).toEqual([
			"action:Rain on the roof.",
			"scene_heading:INT. KITCHEN - NIGHT",
			"action:The drawer is empty.",
			"transition:CUT TO:",
			"scene_heading:EXT. STREET - DAY",
			"action:Ravi runs.",
		]);
		editor.commands.undo();
		expect(summary(editor)[3]).toBe("character:MEERA");
		expect(summary(editor)).toHaveLength(7);
	});

	it("continues at the end of a scene with correctly typed elements after the line", async () => {
		const doc = scriptDoc();
		const editor = pencilled(doc);
		const calls = suggesting();
		select(editor, at(editor, 4, 16));
		askForSuggestion(editor, doc, "p1", {
			mode: "continue",
			target: continueTarget(editor.state),
		});
		await waitFor(() => expect(calls).toHaveLength(1));
		const body = calls[0]?.body;
		expect(body?.from).toEqual(body?.to);
		expect(resolved(doc, body?.from.anchor ?? {})).toEqual({ element: 4 });
		calls[0]?.stream.send({
			type: "suggestion",
			index: 0,
			elements: [
				{ type: "action", content: [{ text: "Meera looks at the door." }] },
				{ type: "character", content: [{ text: "MEERA" }] },
				{ type: "dialogue", content: [{ text: "Ravi." }] },
			],
		});
		calls[0]?.stream.send(doneEvent);
		await waitFor(() =>
			expect(pendingSuggestion(editor.state)?.status).toBe("ready"),
		);
		acceptSuggestion(editor);
		expect(summary(editor).slice(4, 8)).toEqual([
			"dialogue:The key is gone.",
			"action:Meera looks at the door.",
			"character:MEERA",
			"dialogue:Ravi.",
		]);
		expect(summary(editor)[8]).toBe("scene_heading:EXT. STREET - DAY");
	});
});
