import { FORMATS, layout } from "@scene/script";
import { COVERAGE_SECTIONS, type CoverageSection } from "@scene/shared";
import type { AppDeps } from "../app";
import { budgetFor, loadMaterial } from "./material";
import { COVERAGE_REQUEST, coverageSystem } from "./prompts/coverage";
import { buildReading, scriptElements } from "./reading";
import { createRefParser, refResolver } from "./references";
import type { ReaderRequest } from "./request";
import { recordUsage } from "./settings";
import { drain, type Send } from "./stream";

const HEADINGS: Record<string, CoverageSection> = {
	logline: "logline",
	synopsis: "synopsis",
	"what works": "works",
	"what needs work": "needs_work",
	questions: "questions",
};

function sectionOf(line: string): CoverageSection | null {
	const match = /^\s*#{1,6}\s*(.+?)\s*:?\s*$/.exec(line);
	if (!match) return null;
	const name = HEADINGS[(match[1] ?? "").toLowerCase()];
	return name && COVERAGE_SECTIONS.includes(name) ? name : null;
}

// Splits the model's text into section events at its `## Heading` lines. A line that could still
// become a heading is held until it is complete, and line breaks are held until more text follows,
// so a section neither starts nor ends with blank lines.
function createSectionParser(
	onSection: (name: CoverageSection) => void,
	onText: (text: string) => void,
) {
	let line = "";
	let breaks = 0;
	let started = false;
	const text = (value: string) => {
		if (!value) return;
		onText(started ? "\n".repeat(breaks) + value : value);
		started = true;
		breaks = 0;
	};
	return {
		push(delta: string) {
			for (const char of delta) {
				if (char !== "\n") {
					line += char;
					continue;
				}
				const section = sectionOf(line);
				if (section) {
					onSection(section);
					started = false;
				} else {
					text(line);
					if (started) breaks++;
				}
				line = "";
			}
			if (line && !line.trimStart().startsWith("#")) {
				text(line);
				line = "";
			}
		},
		end() {
			const section = sectionOf(line);
			if (section) onSection(section);
			else text(line);
			line = "";
		},
	};
}

export async function prepareCoverage(deps: AppDeps, request: ReaderRequest) {
	const material = await loadMaterial(deps, request.projectId);
	const elements = scriptElements(material.script);
	const pages = layout({ titlePage: {}, elements }, material.format);
	const underAPage =
		pages.length < 2 &&
		(pages[0]?.length ?? 0) < FORMATS[material.format].linesPerPage;
	const reading = buildReading({
		title: material.title,
		format: material.format,
		elements,
		boards: [],
		characters: [],
		focus: null,
		budgetTokens: await budgetFor(
			request.model,
			coverageSystem("") + COVERAGE_REQUEST,
		),
		includeBoards: false,
	});

	return async (send: Send, signal: AbortSignal) => {
		if (underAPage) {
			send({
				type: "error",
				code: "reader_nothing_to_read",
				message:
					"The script is under a page long, so there is not enough to cover yet.",
			});
			return;
		}
		send({ type: "read", ...reading.summary });
		const refs = createRefParser(refResolver(reading, material.script));
		const emitRefs = (pieces: ReturnType<typeof refs.push>) => {
			for (const piece of pieces) send(piece);
		};
		const sections = createSectionParser(
			(name) => {
				emitRefs(refs.end());
				send({ type: "section", name });
			},
			(text) => emitRefs(refs.push(text)),
		);
		const usage = await drain(
			request.model.streamText({
				feature: "coverage",
				system: coverageSystem(reading.text),
				messages: [{ role: "user", content: COVERAGE_REQUEST }],
				signal,
			}),
			(text) => sections.push(text),
		);
		sections.end();
		emitRefs(refs.end());
		await recordUsage(deps.db, {
			...request.usageEntry,
			feature: "coverage",
			usage,
		});
		send({ type: "done", usage });
	};
}
