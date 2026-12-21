import { assemble, HONESTY, LABELS, MATERIAL, VOICE, WHO } from "./common";

const TASK = `The writer is in the middle of writing and asks you a question about their own project: where something was last seen, what a character knows at a given point, whether something was set up, what a board note says. Answer from the reading. Name the scenes, lines, or board items you relied on, with their labels, so the writer can jump straight there. Prefer the most specific line over the scene heading. If the reading left some scenes out (it says so in an outline), and the answer may lie in them, say that you could not read those scenes rather than concluding the script does not say.

A good answer is short: often one or two sentences with a label or two. Earlier questions and answers in the conversation are context for follow-ups; the reading is always the current script, so if it disagrees with an earlier answer, the reading is right.`;

export function askSystem(reading: string): string {
	return assemble([WHO, TASK, LABELS, HONESTY, VOICE, MATERIAL], reading);
}
