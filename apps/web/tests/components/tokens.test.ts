import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const webRoot = resolve(import.meta.dirname, "../..");
const css = readFileSync(resolve(webRoot, "src/styles/app.css"), "utf8");
// The same text with the formatter's line breaks inside a value taken out.
const flatCss = css
	.replace(/\(\s+/g, "(")
	.replace(/,\s+/g, ", ")
	.replace(/\s+\)/g, ")");

function sourceFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return sourceFiles(path);
		return /\.(tsx?|css)$/.test(name) ? [path] : [];
	});
}

const sources = sourceFiles(resolve(webRoot, "src")).map((path) => ({
	path,
	text: readFileSync(path, "utf8"),
}));

// The colour table in DESIGN.md.
const COLOURS: Record<string, [string, string]> = {
	canvas: ["#e9e9e6", "#101012"],
	surface: ["#f6f6f4", "#18181b"],
	raised: ["#ffffff", "#212125"],
	page: ["#ffffff", "#1e1e21"],
	ink: ["#17171a", "#e8e8e4"],
	"ink-2": ["#4a4a50", "#b4b4b0"],
	muted: ["#68686f", "#8a8a90"],
	rule: ["#dadad6", "#2c2c31"],
	"rule-strong": ["#858580", "#6b6b76"],
	mark: ["#ffe566", "#5c4b0a"],
	"mark-tint": ["rgb(255 229 102 / 0.45)", "rgb(92 75 10 / 0.7)"],
	"mark-edge": ["#9e7e00", "#e6c84a"],
	"on-mark": ["#17171a", "#fbe9a3"],
	danger: ["#b3261e", "#f2867e"],
	ok: ["#1f7a4d", "#62c08e"],
	// Blue pencil: what the Reader wrote, and nothing else (DESIGN.md, The Reader).
	pencil: ["#3565cf", "#7ea2f0"],
	"pencil-tint": ["rgb(53 101 207 / 0.08)", "rgb(126 162 240 / 0.12)"],
};

// The revision colours table in DESIGN.md. Each light value is at least 3:1 against the light
// board; every dark value already is against the dark one.
const REVISIONS: Record<string, [string, string]> = {
	blue: ["#3f6fd8", "#7ea2f0"],
	pink: ["#d8518b", "#ee8db5"],
	yellow: ["#9e7e00", "#e6c84a"],
	green: ["#2c8551", "#6cc48d"],
	goldenrod: ["#b47413", "#e0a548"],
	salmon: ["#dc5734", "#f29a80"],
	cherry: ["#b8322f", "#e8706c"],
};

describe("design tokens", () => {
	it.each(Object.entries(REVISIONS))(
		"defines revision %s as a light-dark pair",
		(name, [light, dark]) => {
			expect(css).toContain(
				`--color-rev-${name}: light-dark(${light}, ${dark});`,
			);
		},
	);

	it.each(Object.entries(COLOURS))(
		"defines %s as a light-dark pair",
		(name, [light, dark]) => {
			expect(flatCss).toContain(
				`--color-${name}: light-dark(${light}, ${dark});`,
			);
		},
	);

	it("gives the white page the same colour pairs as the tokens it repeats", () => {
		const page = readFileSync(
			resolve(webRoot, "src/features/page/page.css"),
			"utf8",
		);
		const block = page.slice(page.indexOf(".script-sheet[data-white-page] {"));
		const repeated = [
			...block
				.slice(0, block.indexOf("}"))
				.matchAll(/(--color-[\w-]+): (light-dark\([^;]+\));/g),
		];
		expect(repeated.length).toBeGreaterThan(8);
		for (const [, name, value] of repeated)
			expect(css, name).toContain(`${name}: ${value};`);
	});

	it("defines the type scale", () => {
		for (const name of [
			"display",
			"title",
			"body",
			"strong",
			"label",
			"small",
			"script",
		])
			expect(css).toMatch(new RegExp(`--text-${name}:`));
		expect(css).toContain("--text-display--letter-spacing: -0.01em;");
	});

	it("defines radius, the three depths, and motion", () => {
		for (const token of [
			"--radius-control: 4px",
			"--radius-card: 8px",
			"--radius-dialog: 12px",
			"--radius-page: 2px",
			"--shadow-raised: 0 1px 2px rgb(0 0 0 / 0.06), 0 4px 12px rgb(0 0 0 / 0.08)",
			"--shadow-overlay: 0 8px 32px rgb(0 0 0 / 0.18)",
			"--duration-press: 120ms",
			"--duration-menu: 180ms",
			"--duration-panel: 240ms",
			"--ease-standard: cubic-bezier(0.2, 0, 0, 1)",
		])
			expect(css).toContain(token);
	});

	it("names the stacking order, lowest first", () => {
		const order = ["base", "sticky", "floating", "menu", "dialog", "toast"];
		const values = order.map((name) =>
			Number(css.match(new RegExp(`--z-${name}: (\\d+);`))?.[1]),
		);
		expect(values.every(Number.isFinite)).toBe(true);
		expect([...values].sort((a, b) => a - b)).toEqual(values);
		expect(new Set(values).size).toBe(order.length);
	});

	it("themes the browser's own surfaces", () => {
		expect(css).toMatch(/::selection\s*{[^}]*var\(--color-mark\)/);
		expect(css).toMatch(/caret-color: var\(--color-ink\)/);
		expect(css).toMatch(/scrollbar-color: var\(--color-rule-strong\)/);
		// A reserved gutter on a screen that never scrolls the document (Script, Desk) showed as a
		// strip of canvas beside the bar wherever scroll bars take room.
		expect(css).not.toMatch(/scrollbar-gutter/);
		expect(css).toMatch(/:focus-visible\s*{[^}]*2px solid var\(--color-ink\)/);
	});

	it("bundles IBM Plex Sans and Courier Prime and has no serif face", () => {
		expect(css).toMatch(/--font-sans:\s*"IBM Plex Sans"/);
		expect(css).toMatch(/--font-script: "Courier Prime"/);
		const main = readFileSync(resolve(webRoot, "src/main.tsx"), "utf8");
		for (const file of [
			"ibm-plex-sans/400",
			"ibm-plex-sans/500",
			"ibm-plex-sans/600",
		])
			expect(main).toContain(`@fontsource/${file}.css`);
		expect(main).toContain("@fontsource/courier-prime/400.css");
		expect(main).toContain("@fontsource/courier-prime/700-italic.css");
		const html = readFileSync(resolve(webRoot, "index.html"), "utf8");
		expect(html).not.toMatch(/fonts\.(googleapis|gstatic)/);
	});
});

describe("source files", () => {
	const OLD =
		/\b(?:bg|text|border|ring|fill|stroke|outline|divide|decoration|accent|from|to)-(?:paper|sheet|ink-soft|accent-soft|accent|on-accent)\b|--color-(?:paper|sheet|ink-soft|accent|accent-soft|on-accent)\b|\bfont-(?:serif|mono)\b|--font-(?:serif|mono)\b/;

	it.each(sources.map((s) => [s.path.slice(webRoot.length + 1), s.text]))(
		"%s uses no retired token",
		(_path, text) => {
			expect(text).not.toMatch(OLD);
		},
	);

	it.each(
		sources
			.filter((s) => !s.path.endsWith("app.css"))
			.map((s) => [s.path.slice(webRoot.length + 1), s.text]),
	)("%s uses no raw z-index", (_path, text) => {
		// React Flow's node zIndex orders nodes inside the board, not interface layers.
		expect(text).not.toMatch(/\bz-(?:\d+|\[[^\]]+\])/);
		expect(text).not.toMatch(/z-index:\s*-?\d/);
	});
});
