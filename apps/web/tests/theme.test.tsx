import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockFetch, openInstance, signedIn, signedOut } from "./helpers";
import { renderAt } from "./render";

const KEY = "scene:theme";
const root = document.documentElement;

function colorSchemeMeta() {
	return document.querySelector('meta[name="color-scheme"]');
}

// A stand-in for the system setting that the test can flip.
function fakeSystem(dark: boolean) {
	const listeners = new Set<() => void>();
	const query = {
		get matches() {
			return dark;
		},
		media: "(prefers-color-scheme: dark)",
		addEventListener: (_type: string, listener: () => void) =>
			listeners.add(listener),
		removeEventListener: (_type: string, listener: () => void) =>
			listeners.delete(listener),
	};
	vi.stubGlobal(
		"matchMedia",
		vi.fn(() => query),
	);
	return {
		set(next: boolean) {
			dark = next;
			for (const listener of listeners) listener();
		},
	};
}

// Node's own localStorage shadows jsdom's and is unavailable without a storage file.
function memoryStorage(): Storage {
	const values = new Map<string, string>();
	return {
		get length() {
			return values.size;
		},
		clear: () => values.clear(),
		getItem: (key) => values.get(key) ?? null,
		key: (index) => [...values.keys()][index] ?? null,
		removeItem: (key) => {
			values.delete(key);
		},
		setItem: (key, value) => {
			values.set(key, String(value));
		},
	};
}

// What a browser with storage switched off does: touching localStorage throws. The afterEach in
// setup.ts puts the original back.
function blockStorage() {
	Object.defineProperty(globalThis, "localStorage", {
		configurable: true,
		get() {
			throw new DOMException("Storage is disabled", "SecurityError");
		},
	});
}

// The module keeps the choice in memory, so every test loads a fresh copy.
async function loadTheme() {
	vi.resetModules();
	return import("../src/lib/theme");
}

beforeEach(() => {
	vi.stubGlobal("localStorage", memoryStorage());
	root.removeAttribute("data-theme");
	const meta = document.createElement("meta");
	meta.name = "color-scheme";
	meta.content = "light dark";
	document.head.append(meta);
});

afterEach(() => {
	colorSchemeMeta()?.remove();
});

describe("theme choice", () => {
	it("is System when nothing is stored", async () => {
		fakeSystem(false);
		const theme = await loadTheme();
		expect(theme.getTheme()).toEqual({ choice: "system", resolved: "light" });
	});

	it("reads a stored choice", async () => {
		fakeSystem(false);
		localStorage.setItem(KEY, "dark");
		const theme = await loadTheme();
		expect(theme.getTheme()).toEqual({ choice: "dark", resolved: "dark" });
	});

	it("treats a stored value it does not know as System", async () => {
		fakeSystem(true);
		localStorage.setItem(KEY, "purple");
		const theme = await loadTheme();
		expect(theme.getTheme()).toEqual({ choice: "system", resolved: "dark" });
	});

	it("stores a forced choice and puts it on the root element", async () => {
		fakeSystem(true);
		const theme = await loadTheme();
		theme.setThemeChoice("light");
		expect(localStorage.getItem(KEY)).toBe("light");
		expect(root.getAttribute("data-theme")).toBe("light");
		expect(colorSchemeMeta()?.getAttribute("content")).toBe("light");
		expect(theme.getTheme()).toEqual({ choice: "light", resolved: "light" });
	});

	it("removes the stored value and the attribute for System", async () => {
		fakeSystem(true);
		localStorage.setItem(KEY, "light");
		root.setAttribute("data-theme", "light");
		const theme = await loadTheme();
		theme.setThemeChoice("system");
		expect(localStorage.getItem(KEY)).toBeNull();
		expect(root.hasAttribute("data-theme")).toBe(false);
		expect(colorSchemeMeta()?.getAttribute("content")).toBe("light dark");
		expect(theme.getTheme()).toEqual({ choice: "system", resolved: "dark" });
	});

	it("follows a change of the system setting only in System mode", async () => {
		const system = fakeSystem(false);
		const theme = await loadTheme();
		const listener = vi.fn();
		const stop = theme.subscribeTheme(listener);

		theme.setThemeChoice("light");
		listener.mockClear();
		system.set(true);
		expect(listener).not.toHaveBeenCalled();
		expect(theme.getTheme()).toEqual({ choice: "light", resolved: "light" });

		theme.setThemeChoice("system");
		listener.mockClear();
		system.set(false);
		expect(listener).toHaveBeenCalledTimes(1);
		expect(theme.getTheme()).toEqual({ choice: "system", resolved: "light" });
		stop();
	});

	it("picks up a choice made in another tab", async () => {
		fakeSystem(false);
		const theme = await loadTheme();
		const listener = vi.fn();
		const stop = theme.subscribeTheme(listener);

		localStorage.setItem(KEY, "dark");
		window.dispatchEvent(
			new StorageEvent("storage", { key: KEY, newValue: "dark" }),
		);
		expect(listener).toHaveBeenCalled();
		expect(theme.getTheme().choice).toBe("dark");
		expect(root.getAttribute("data-theme")).toBe("dark");
		stop();
	});

	it("keeps working for the session when storage is unavailable", async () => {
		fakeSystem(false);
		blockStorage();
		const theme = await loadTheme();
		expect(theme.getTheme().choice).toBe("system");
		expect(() => theme.setThemeChoice("dark")).not.toThrow();
		expect(root.getAttribute("data-theme")).toBe("dark");
		expect(theme.getTheme().choice).toBe("dark");
	});
});

describe("the script in index.html", () => {
	const html = readFileSync(
		resolve(import.meta.dirname, "../index.html"),
		"utf8",
	);
	const inline = html.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? "";

	function runInline() {
		new Function(inline)();
	}

	it("runs before the stylesheet and the app", () => {
		const scriptAt = html.indexOf("<script>");
		expect(scriptAt).toBeGreaterThan(-1);
		expect(scriptAt).toBeLessThan(html.indexOf('type="module"'));
		expect(scriptAt).toBeLessThan(html.indexOf("</head>"));
	});

	it("sets the stored choice on the root element", () => {
		localStorage.setItem(KEY, "dark");
		runInline();
		expect(root.getAttribute("data-theme")).toBe("dark");
		expect(colorSchemeMeta()?.getAttribute("content")).toBe("dark");
	});

	it("leaves the root element alone for System or an unknown value", () => {
		localStorage.setItem(KEY, "purple");
		runInline();
		expect(root.hasAttribute("data-theme")).toBe(false);
		expect(colorSchemeMeta()?.getAttribute("content")).toBe("light dark");
	});

	it("does not throw when storage is unavailable", () => {
		blockStorage();
		expect(runInline).not.toThrow();
		expect(root.hasAttribute("data-theme")).toBe(false);
	});
});

describe("theme switch", () => {
	async function renderSwitch() {
		const { ThemeSwitch } = await import("../src/components/ThemeSwitch");
		render(<ThemeSwitch />);
		return screen.getByRole("radiogroup", { name: "Theme" });
	}

	beforeEach(() => {
		vi.resetModules();
	});

	it("offers Light, Dark, and System, with System chosen by default", async () => {
		fakeSystem(true);
		const group = await renderSwitch();
		const radios = within(group).getAllByRole("radio");
		expect(radios.map((radio) => radio.getAttribute("aria-label"))).toEqual([
			"Light",
			"Dark",
			"System",
		]);
		expect(within(group).getByRole("radio", { name: "System" })).toBeChecked();
	});

	it("applies a choice at once", async () => {
		fakeSystem(true);
		const group = await renderSwitch();
		await userEvent
			.setup()
			.click(within(group).getByRole("radio", { name: "Light" }));
		expect(within(group).getByRole("radio", { name: "Light" })).toBeChecked();
		expect(root.getAttribute("data-theme")).toBe("light");
		expect(localStorage.getItem(KEY)).toBe("light");
	});

	it("works from the keyboard", async () => {
		fakeSystem(false);
		const group = await renderSwitch();
		const user = userEvent.setup();
		await user.tab();
		expect(within(group).getByRole("radio", { name: "System" })).toHaveFocus();
		await user.keyboard("{ArrowLeft}");
		expect(within(group).getByRole("radio", { name: "Dark" })).toBeChecked();
		expect(root.getAttribute("data-theme")).toBe("dark");
	});

	it("follows a choice made in another tab", async () => {
		fakeSystem(false);
		const group = await renderSwitch();
		act(() => {
			localStorage.setItem(KEY, "dark");
			window.dispatchEvent(
				new StorageEvent("storage", { key: KEY, newValue: "dark" }),
			);
		});
		expect(within(group).getByRole("radio", { name: "Dark" })).toBeChecked();
	});

	it("says what System resolves to right now, in its tooltip", async () => {
		const system = fakeSystem(true);
		await renderSwitch();
		await userEvent.setup().tab();
		expect(await screen.findByRole("tooltip")).toHaveTextContent(
			"System (dark)",
		);
		act(() => system.set(false));
		expect(screen.getByRole("tooltip")).toHaveTextContent("System (light)");
	});

	it("is a segmented control", async () => {
		fakeSystem(false);
		const group = await renderSwitch();
		expect(group).toHaveClass("rounded-control");
		expect(
			within(group).getByRole("radio", { name: "System" }).closest("label"),
		).toHaveAttribute("data-selected");
	});
});

describe("where the switch appears", () => {
	beforeEach(() => {
		vi.resetModules();
		fakeSystem(false);
	});

	it("is on the sign-in page", async () => {
		mockFetch({ ...signedOut, ...openInstance });
		renderAt("/sign-in");
		expect(
			await screen.findByRole("radiogroup", { name: "Theme" }),
		).toBeInTheDocument();
	});

	it("is in the header of signed-in pages", async () => {
		mockFetch({
			...signedIn,
			...openInstance,
			"GET /api/projects": { body: { projects: [] } },
		});
		renderAt("/");
		const header = await screen.findByRole("banner");
		expect(
			await within(header).findByRole("radiogroup", { name: "Theme" }),
		).toBeInTheDocument();
	});
});
