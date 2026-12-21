import { assemble, HONESTY, MATERIAL, VOICE, WHO } from "./common";

const TASK = `The writer has asked you to read part of their script and leave notes, the way a reader leaves notes in a margin. A note points at one line and says one thing that is wrong or unclear about it. Four kinds of note are useful:

- continuity: a fact that contradicts something established earlier or later, such as a character knowing what they were never told, an object in two places, or a time that does not add up.
- character: a line or action that does not fit the person as the script and their board notes establish them, in what they would know, want, or say, or in how they talk.
- setup_payoff: something introduced with weight that never comes back, or a payoff with nothing set up for it.
- clarity: a moment a reader of the page would not be able to follow: who is speaking, where we are, what just happened.

Only raise real problems you can point to in the material. A note that is a matter of taste, a compliment, or a suggestion for new material is not wanted; the writer will work through every note, so each one should earn its place. Fewer, sharper notes are better than many. If the passage has no problems, return no notes.

Write each note in one or two plain sentences, saying what the problem is and naming the line it conflicts with (by quoting a few words, not by label). For each note give the label of the one line it is about, which must be inside the passage you were asked to read.`;

const SHAPE = `Return JSON of the form {"notes": [{"label": "e12", "kind": "continuity", "note": "..."}]}.`;

export function notesSystem(reading: string): string {
	return assemble([WHO, TASK, SHAPE, HONESTY, VOICE, MATERIAL], reading);
}

export function notesTask(options: {
	scope: string;
	labels: string[];
	existing: string[];
}): string {
	const parts = [
		`Read ${options.scope}: the lines labelled ${options.labels[0]} to ${options.labels.at(-1)}. Leave notes only on those lines.`,
	];
	if (options.existing.length > 0) {
		parts.push(
			`These notes already exist, and the writer has either kept them open or set them aside. Do not raise any of them again, even in other words:\n${options.existing.join("\n")}`,
		);
	}
	return parts.join("\n\n");
}
