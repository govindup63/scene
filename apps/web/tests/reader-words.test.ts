import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// DESIGN.md, The Reader, Who it is: it is the Reader, never "AI" or an assistant; its icon is a
// pair of reading glasses, never sparkles, stars, wands, or robots; and nothing pulses, spins,
// or shimmers. This reads the interface's source and fails on any of them.

// Vitest runs from apps/web.
const SRC = join(process.cwd(), "src");

function files(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return files(path);
		return /\.(tsx?|css)$/.test(entry.name) ? [path] : [];
	});
}

// Comments may explain the rule; only code and the words on screen count.
function withoutComments(source: string): string {
	return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

const BANNED_ICONS =
	/^(Sparkles?|Star|Stars|Wand|Wand2|WandSparkles|Bot|BotMessageSquare|BotOff|Brain|BrainCircuit|Cpu)(Icon)?$/;

function problemsIn(source: string): string[] {
	const code = withoutComments(source);
	const problems: string[] = [];
	for (const match of code.matchAll(/\b(AI|A\.I\.)\b/g))
		problems.push(`"${match[0]}"`);
	for (const match of code.matchAll(/\b(assistant|copilot|chatbot)\b/gi))
		problems.push(`"${match[0]}"`);
	for (const match of code.matchAll(
		/import\s*{([^}]*)}\s*from\s*"lucide-react"/g,
	))
		for (const name of (match[1] ?? "").split(",")) {
			const icon = name.trim().split(/\s+as\s+/)[0] ?? "";
			if (BANNED_ICONS.test(icon)) problems.push(`icon ${icon}`);
		}
	for (const match of code.matchAll(
		/animate-(pulse|spin|ping|bounce)|shimmer|typing-cursor|caret-blink/g,
	))
		problems.push(`motion ${match[0]}`);
	return problems;
}

describe("the words and icons of the interface", () => {
	it("finds what it is looking for", () => {
		expect(problemsIn("<Button>Ask AI</Button>")).toEqual(['"AI"']);
		expect(problemsIn('label="Your writing assistant"')).toEqual([
			'"assistant"',
		]);
		expect(
			problemsIn('import { Glasses, Sparkles } from "lucide-react";'),
		).toEqual(["icon Sparkles"]);
		expect(problemsIn('className="animate-pulse"')).toEqual([
			"motion animate-pulse",
		]);
		expect(problemsIn("// Not AI, the Reader.\nconst a = 1;")).toEqual([]);
		expect(problemsIn('const label = "Said";')).toEqual([]);
	});

	it("never calls the Reader AI or an assistant, never uses a banned icon, and never pulses", () => {
		const found = files(SRC).flatMap((path) =>
			problemsIn(readFileSync(path, "utf8")).map(
				(problem) => `${path.slice(SRC.length + 1)}: ${problem}`,
			),
		);
		expect(found).toEqual([]);
	});
});
