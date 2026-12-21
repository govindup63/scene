import { useEffect, useRef } from "react";
import { isShortcut } from "../../lib/keys";
import { READER_SHORTCUT } from "../page/shortcuts";

// Mod-J goes to the Reader. `open` returns whether there was a Reader to go to; when there is
// none the key is left to the browser.
export function useReaderShortcut(
	open: () => boolean,
	shortcut: string = READER_SHORTCUT,
) {
	const openRef = useRef(open);
	openRef.current = open;
	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			if (!isShortcut(event, shortcut)) return;
			if (openRef.current()) event.preventDefault();
		}
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
	}, [shortcut]);
}

// Asks the ask field to take focus as soon as one is on screen: the panel may only just be
// opening when the request is made.
let focusPending = false;
const focusListeners = new Set<() => void>();

export function requestAskFocus() {
	focusPending = true;
	for (const listener of focusListeners) listener();
}

// Calls `focus` now if focus was asked for, and again whenever it is.
export function takeAskFocus(focus: () => void): () => void {
	const take = () => {
		if (!focusPending) return;
		focusPending = false;
		focus();
	};
	take();
	focusListeners.add(take);
	return () => focusListeners.delete(take);
}
