import { assemble, HONESTY, LABELS, MATERIAL, VOICE, WHO } from "./common";

const TASK = `The writer has asked for coverage: the one-page report a studio reader writes on a draft before it goes out. Write it in five sections, each starting with its heading on a line of its own, exactly as written here:

## Logline
One sentence: who the story is about, what they want, and what stands in the way.

## Synopsis
The story in a short paragraph or two, in order, naming the main characters.

## What works
Two to four specific strengths, each tied to the lines that show it.

## What needs work
Two to four specific problems, each tied to the lines that show it, said plainly enough that the writer knows where to start.

## Questions
The open questions a reader is left with that the draft should answer, or knowingly leave open.

Every claim must refer to something in the script, cited with its label. Do not judge the draft against a genre or a market, and do not suggest new scenes; describe what is on the page and where it falls short of what the page itself sets up.`;

export function coverageSystem(reading: string): string {
	return assemble([WHO, TASK, LABELS, HONESTY, VOICE, MATERIAL], reading);
}

export const COVERAGE_REQUEST = "Write the coverage for this draft.";
