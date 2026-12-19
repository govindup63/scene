// Whether a key press is `shortcut`, written in the keymap form ("Mod-Shift-F"). Mod is Cmd or
// Ctrl. A letter is matched by its key's place on the keyboard, since Alt and Shift change the
// character it types.
export function isShortcut(event: KeyboardEvent, shortcut: string): boolean {
	const parts = shortcut.split("-");
	const key = parts.pop() ?? "";
	if ((event.metaKey || event.ctrlKey) !== parts.includes("Mod")) return false;
	if (event.shiftKey !== parts.includes("Shift")) return false;
	if (event.altKey !== parts.includes("Alt")) return false;
	if (/^[a-z]$/i.test(key)) return event.code === `Key${key.toUpperCase()}`;
	return event.key === key;
}
