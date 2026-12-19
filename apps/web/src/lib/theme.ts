import { useSyncExternalStore } from "react";

// The inline script in index.html reads the same key before the first paint.
const KEY = "scene:theme";
const SYSTEM_DARK = "(prefers-color-scheme: dark)";

export const THEME_CHOICES = ["light", "dark", "system"] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];
export type Theme = { choice: ThemeChoice; resolved: "light" | "dark" };

function isChoice(value: unknown): value is ThemeChoice {
	return THEME_CHOICES.includes(value as ThemeChoice);
}

// Storage can be switched off or throw (private windows, blocked cookies). The choice then lasts
// for this page only.
function readStored(): ThemeChoice {
	try {
		const value = localStorage.getItem(KEY);
		return isChoice(value) ? value : "system";
	} catch {
		return "system";
	}
}

function writeStored(choice: ThemeChoice) {
	try {
		if (choice === "system") localStorage.removeItem(KEY);
		else localStorage.setItem(KEY, choice);
	} catch {
		// Kept in memory instead; see readStored.
	}
}

function systemDark() {
	return window.matchMedia(SYSTEM_DARK).matches;
}

function resolve(choice: ThemeChoice): Theme {
	const resolved =
		choice === "system" ? (systemDark() ? "dark" : "light") : choice;
	return { choice, resolved };
}

function apply(choice: ThemeChoice) {
	const root = document.documentElement;
	if (choice === "system") root.removeAttribute("data-theme");
	else root.setAttribute("data-theme", choice);
	document
		.querySelector('meta[name="color-scheme"]')
		?.setAttribute("content", choice === "system" ? "light dark" : choice);
}

let current: Theme | null = null;
const listeners = new Set<() => void>();

export function getTheme(): Theme {
	current ??= resolve(readStored());
	return current;
}

function update(next: Theme) {
	const previous = getTheme();
	if (next.choice === previous.choice && next.resolved === previous.resolved)
		return;
	current = next;
	for (const listener of listeners) listener();
}

export function setThemeChoice(choice: ThemeChoice) {
	writeStored(choice);
	apply(choice);
	update(resolve(choice));
}

function onStorage(event: StorageEvent) {
	if (event.key !== KEY && event.key !== null) return;
	const choice = readStored();
	apply(choice);
	update(resolve(choice));
}

function onSystemChange() {
	const { choice } = getTheme();
	if (choice === "system") update(resolve(choice));
}

export function subscribeTheme(listener: () => void) {
	// Read now, so a later change from another tab is compared with what this page had.
	getTheme();
	if (listeners.size === 0) {
		window.addEventListener("storage", onStorage);
		window.matchMedia(SYSTEM_DARK).addEventListener("change", onSystemChange);
	}
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
		if (listeners.size === 0) {
			window.removeEventListener("storage", onStorage);
			window
				.matchMedia(SYSTEM_DARK)
				.removeEventListener("change", onSystemChange);
		}
	};
}

export function useTheme(): Theme {
	return useSyncExternalStore(subscribeTheme, getTheme);
}
