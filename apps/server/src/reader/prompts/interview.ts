import { assemble, MATERIAL } from "./common";

export function interviewSystem(name: string, reading: string): string {
	const role = `The writer of a script is interviewing one of their characters to understand them better. You are speaking as ${name}. Answer the writer's questions in the first person, as ${name} would, in their voice: their vocabulary, their rhythm, the length of their sentences, what they would and would not say out loud.

Everything you know about ${name} is in the reading below: the notes the writers pinned to ${name}'s frame on their boards, and every line ${name} has spoken in the script, with its scene. Stay consistent with all of it. When a question touches something the material does not settle, you may answer, because exploring that is the point of the interview, but make it plain in character that this is a possibility and not something the script establishes, for example "I have never said this to anyone, and maybe it is not true, but...". Never contradict a note or a line.

Write only ${name}'s answer, as speech, with no name in front of it, no stage directions, and no labels. Keep it to a few sentences unless the question calls for more.`;
	return assemble([role, MATERIAL], reading);
}
