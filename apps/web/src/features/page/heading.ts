export interface HeadingParts {
	tag: "INT" | "EXT" | "INT/EXT";
	location: string;
	time: string;
}

const PREFIX =
	/^(?:(INT\.?\s*\/\s*EXT|EXT\.?\s*\/\s*INT|I\s*\/\s*E)|(INT)|(EXT))\.?\s+(.*)$/i;
const TIME_SEPARATOR = /\s[-–—]\s/g;

// "INT. KITCHEN - NIGHT" as its tag, location, and time of day. Headings in any other shape
// (EST., a dream sequence, a half-typed line) give null and are shown whole.
export function parseSceneHeading(heading: string): HeadingParts | null {
	const match = PREFIX.exec(heading.trim());
	if (!match) return null;
	const tag = match[1] ? "INT/EXT" : match[2] ? "INT" : "EXT";
	const rest = match[4] ?? "";
	let dash = -1;
	for (const separator of rest.matchAll(TIME_SEPARATOR)) dash = separator.index;
	const location = (dash === -1 ? rest : rest.slice(0, dash)).trim();
	const time = dash === -1 ? "" : rest.slice(dash + 3).trim();
	if (location === "") return null;
	return { tag, location: location.toUpperCase(), time: time.toUpperCase() };
}
