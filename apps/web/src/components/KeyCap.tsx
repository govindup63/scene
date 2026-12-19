import type { ReactNode } from "react";

const IS_MAC =
	typeof navigator !== "undefined" &&
	/Mac|iP(hone|[oa]d)/.test(navigator.platform);

const NAMES: Record<string, [mac: string, other: string]> = {
	mod: ["⌘", "Ctrl"],
	shift: ["⇧", "Shift"],
	alt: ["⌥", "Alt"],
	ctrl: ["⌃", "Ctrl"],
	escape: ["Esc", "Esc"],
	enter: ["↵", "Enter"],
	backspace: ["⌫", "Backspace"],
	delete: ["⌦", "Delete"],
};

// "Mod-Shift-b" (the form Tiptap and the keymaps use) to the keys a person presses.
export function shortcutKeys(spec: string, mac = IS_MAC): string[] {
	return spec.split("-").map((part) => {
		const named = NAMES[part.toLowerCase()];
		if (named) return mac ? named[0] : named[1];
		return part.length === 1 ? part.toUpperCase() : part;
	});
}

export function KeyCap({ children }: { children: ReactNode }) {
	return <kbd className="keycap">{children}</kbd>;
}

export function Shortcut({
	keys,
	className = "",
}: {
	keys: string;
	className?: string;
}) {
	return (
		<span className={`inline-flex items-center gap-0.5 ${className}`}>
			{shortcutKeys(keys).map((key, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: a shortcut can repeat a key
				<KeyCap key={index}>{key}</KeyCap>
			))}
		</span>
	);
}
