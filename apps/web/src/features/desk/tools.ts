import {
	type LucideIcon,
	MousePointer2,
	MoveUpRight,
	Pencil,
	SquareUser,
	Type,
	Upload,
} from "lucide-react";

// Modes stay on until another is chosen; Character and Upload act once.
export type Tool = "select" | "text" | "draw" | "arrow";
export type ToolId = Tool | "character" | "upload";

export const TOOLS: {
	id: ToolId;
	label: string;
	key: string;
	icon: LucideIcon;
}[] = [
	{ id: "select", label: "Select", key: "v", icon: MousePointer2 },
	{ id: "text", label: "Text", key: "t", icon: Type },
	{ id: "draw", label: "Draw", key: "d", icon: Pencil },
	{ id: "arrow", label: "Arrow", key: "a", icon: MoveUpRight },
	{ id: "character", label: "Character", key: "c", icon: SquareUser },
	{ id: "upload", label: "Upload", key: "u", icon: Upload },
];

// The board's other keys, in the keymap form. The shortcut sheet lists these same values.
export const DESK_KEYS = {
	select: "Escape",
	// Handled by React Flow for the selected items.
	move: "Arrows",
	// Handled by ItemResizer.
	resize: "Alt-Arrows",
	duplicate: "Mod-d",
	delete: ["Backspace", "Delete"],
	undo: "Mod-z",
	redo: ["Mod-Shift-z", "Mod-y"],
};

export function toolForKey(key: string) {
	const lower = key.toLowerCase();
	return TOOLS.find((tool) => tool.key === lower);
}

// Letters typed into a note, a field, or anything in a dialog are text, not shortcuts.
export function ignoresShortcuts(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false;
	return (
		target.isContentEditable ||
		target.tagName === "INPUT" ||
		target.tagName === "TEXTAREA" ||
		target.tagName === "SELECT" ||
		target.closest('[role="dialog"], [role="alertdialog"]') !== null
	);
}
