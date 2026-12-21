import type { SuggestMode, SuggestRequest } from "@scene/shared";
import type { Editor } from "@tiptap/core";
import type * as Y from "yjs";
import { api } from "../../../lib/api";
import { failureFor, failureForCode, isOnline, OFFLINE } from "../failures";
import {
	addAlternative,
	finishSuggestion,
	pendingSuggestion,
	startSuggestion,
} from "./suggestion";
import { type PencilTarget, suggestRange } from "./target";

function run(
	editor: Editor,
	doc: Y.Doc,
	projectId: string,
	body: SuggestRequest,
	target: PencilTarget,
) {
	const controller = new AbortController();
	const id = startSuggestion(editor, {
		mode: body.mode,
		body,
		target,
		controller,
		retry: () => tryAgain(editor, doc, projectId),
	});
	if (!isOnline()) {
		finishSuggestion(editor, id, OFFLINE);
		return;
	}
	void (async () => {
		try {
			for await (const event of api.reader.suggest(
				projectId,
				body,
				controller.signal,
			)) {
				if (controller.signal.aborted) return;
				if (event.type === "suggestion")
					addAlternative(editor, id, event.index, event.elements);
				else if (event.type === "done") finishSuggestion(editor, id, null);
				else if (event.type === "error")
					finishSuggestion(
						editor,
						id,
						failureForCode(event.code, event.message),
					);
			}
		} catch (error) {
			if (controller.signal.aborted) return;
			finishSuggestion(editor, id, failureFor(error));
		}
	})();
}

// Asks the Reader for a suggestion: only ever called because the writer chose an action in the
// blue-pencil popover.
export function askForSuggestion(
	editor: Editor,
	doc: Y.Doc,
	projectId: string,
	{
		mode,
		instruction,
		target,
	}: { mode: SuggestMode; instruction?: string; target: PencilTarget },
) {
	const range = suggestRange(doc, editor.state, target);
	const body: SuggestRequest = instruction
		? { mode, instruction, ...range }
		: { mode, ...range };
	run(editor, doc, projectId, body, target);
}

// The same request again, for the same text.
export function tryAgain(editor: Editor, doc: Y.Doc, projectId: string) {
	const pending = pendingSuggestion(editor.state);
	if (!pending) return;
	run(editor, doc, projectId, pending.body, pending.target);
}
