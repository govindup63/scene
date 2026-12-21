import type { CoverageSection } from "@scene/shared";
import type { Segment } from "../ask/conversation";
import { readLine } from "../ask/Exchanges";
import type { CoverageReport } from "./coverage";

export const SECTION_TITLES: Record<CoverageSection, string> = {
	logline: "Logline",
	synopsis: "Synopsis",
	works: "What works",
	needs_work: "What needs work",
	questions: "Questions",
};

export const BYLINE = "Coverage by the Reader";

// A section's words, with each reference written as its label ("Sc. 12, MEERA").
export function sectionText(segments: Segment[]): string {
	return segments
		.map((segment) =>
			segment.type === "text" ? segment.text : segment.ref.label,
		)
		.join("")
		.trim();
}

export function coverageMarkdown(report: CoverageReport): string {
	const lines = [`# ${report.title.toUpperCase()}`, "", BYLINE, ""];
	for (const section of report.sections) {
		lines.push(`## ${SECTION_TITLES[section.name]}`, "");
		lines.push(sectionText(section.segments), "");
	}
	if (report.read) lines.push(readLine(report.read), "");
	return lines.join("\n");
}

// The report as an index card's text, when it is pinned to a board.
export function coverageCardText(report: CoverageReport): string {
	const parts = [`${report.title.toUpperCase()}: COVERAGE`];
	for (const section of report.sections)
		parts.push(
			`${SECTION_TITLES[section.name]}\n${sectionText(section.segments)}`,
		);
	return parts.join("\n\n");
}
