import { z } from "zod";

export const statelessMessage = z.discriminatedUnion("type", [
	z.object({ type: z.literal("characters-changed") }),
	z.object({ type: z.literal("boards-changed") }),
	z.object({ type: z.literal("members-changed") }),
	z.object({ type: z.literal("access-changed"), userId: z.string() }),
	z.object({ type: z.literal("project-deleted") }),
	z.object({ type: z.literal("reader-changed") }),
]);
export type StatelessMessage = z.infer<typeof statelessMessage>;

export function parseStatelessMessage(
	payload: string,
): StatelessMessage | null {
	let value: unknown;
	try {
		value = JSON.parse(payload);
	} catch {
		return null;
	}
	const result = statelessMessage.safeParse(value);
	return result.success ? result.data : null;
}

export interface AwarenessUser {
	id: string;
	name: string;
	color: string;
}
