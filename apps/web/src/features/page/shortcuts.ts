import { isShortcut } from "../../lib/keys";

// Keys the Page answers outside the editor. The shortcut sheet lists these same values.
export const FOCUS_SHORTCUT = "Mod-Shift-F";
export const TITLE_PAGE_SHORTCUT = "Mod-Alt-T";
export const MARGIN_SHORTCUT = "Mod-\\";
// Opens the Reader, on the Script and on the Desk.
export const READER_SHORTCUT = "Mod-J";
// Opens the Reader's blue pencil at the cursor or selection, on the Script.
export const PENCIL_SHORTCUT = "Mod-Shift-J";

export function pageShortcut(
	event: KeyboardEvent,
): "focus" | "title-page" | null {
	if (isShortcut(event, FOCUS_SHORTCUT)) return "focus";
	if (isShortcut(event, TITLE_PAGE_SHORTCUT)) return "title-page";
	return null;
}
