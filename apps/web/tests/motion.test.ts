import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "../src");
const css = readFileSync(join(SRC, "styles/app.css"), "utf8");

function reducedMotionBlock(): string {
	const start = css.indexOf("@media (prefers-reduced-motion: reduce)");
	expect(start).toBeGreaterThan(-1);
	return css.slice(start, css.indexOf("}\n\t}", start));
}

function files(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		return statSync(path).isDirectory() ? files(path) : [path];
	});
}

// The screens this part of the interface owns: their motion must come from the tokens.
const OWNED = [
	"components/toast.tsx",
	"components/ShortcutSheet.tsx",
	"components/NotFound.tsx",
	"components/ui.tsx",
	...files(join(SRC, "features/auth")).map((p) => p.slice(SRC.length + 1)),
	...files(join(SRC, "features/projects")).map((p) => p.slice(SRC.length + 1)),
	...files(join(SRC, "features/admin")).map((p) => p.slice(SRC.length + 1)),
];

describe("motion under reduced motion", () => {
	it("sets every duration to zero", () => {
		const block = reducedMotionBlock();
		for (const name of [
			"--duration-press",
			"--duration-menu",
			"--duration-panel",
			"--default-transition-duration",
		])
			expect(block).toMatch(new RegExp(`${name}:\\s*0s`));
	});

	it("builds every animation from those durations", () => {
		const animations = [...css.matchAll(/--animate-[\w-]+:\s*([^;]+);/g)];
		expect(animations.length).toBeGreaterThan(0);
		for (const [, value] of animations)
			expect(value).toMatch(/var\(--duration-(press|menu|panel)\)/);
	});

	it("uses no literal durations or keyframes in the screens it covers", () => {
		for (const file of OWNED) {
			const source = readFileSync(join(SRC, file), "utf8");
			expect(source, file).not.toMatch(/duration-\[|delay-\[|animate-\[/);
			expect(source, file).not.toMatch(/\d+ms/);
		}
	});
});
