import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const FEATURES = join(__dirname, "../src/features");
const FOLDERS = ["page", "desk", "characters"];

function sources(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return sources(path);
		return /\.tsx?$/.test(name) ? [path] : [];
	});
}

// The text between the parentheses of the call that opens at `start`.
function argumentsAt(source: string, start: number): string {
	let depth = 0;
	for (let i = start; i < source.length; i++) {
		if (source[i] === "(") depth++;
		else if (source[i] === ")" && --depth === 0)
			return source.slice(start + 1, i);
	}
	return source.slice(start + 1);
}

// The last argument at the top level, ignoring commas inside nested calls and template strings.
function lastArgument(args: string): string {
	let depth = 0;
	let inTemplate = false;
	let last = 0;
	for (let i = 0; i < args.length; i++) {
		const c = args[i];
		if (c === "`") inTemplate = !inTemplate;
		if (inTemplate) continue;
		if (c === "(" || c === "{" || c === "[") depth++;
		else if (c === ")" || c === "}" || c === "]") depth--;
		else if (c === "," && depth === 0 && args.slice(i + 1).trim()) last = i + 1;
	}
	return last === 0 ? "" : args.slice(last).trim().replace(/,$/, "");
}

describe("notifications in the Page, the Desk, and characters", () => {
	const files = FOLDERS.flatMap((folder) => sources(join(FEATURES, folder)));

	it("finds the files it checks", () => {
		expect(files.length).toBeGreaterThan(20);
	});

	it("give every toast a tone, so errors and successes are marked", () => {
		const missing: string[] = [];
		for (const file of files) {
			const source = readFileSync(file, "utf8");
			for (const match of source.matchAll(/\btoast\(/g)) {
				const tone = lastArgument(argumentsAt(source, match.index + 5));
				if (!/^"(error|success|info)"$/.test(tone)) {
					const line = source.slice(0, match.index).split("\n").length;
					missing.push(`${file.slice(FEATURES.length + 1)}:${line}`);
				}
			}
			// Handing the toast itself to a callback would show every message as a plain notice.
			for (const match of source.matchAll(/[:(,]\s*toast\s*[,)}]/g)) {
				const line = source.slice(0, match.index).split("\n").length;
				missing.push(`${file.slice(FEATURES.length + 1)}:${line}`);
			}
		}
		expect(missing).toEqual([]);
	});
});
