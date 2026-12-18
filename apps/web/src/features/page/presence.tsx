import type { HocuspocusProvider } from "@hocuspocus/provider";
import type { AwarenessUser } from "@scene/shared";
import { useEffect, useState } from "react";
import { useProject } from "../projects/ProjectContext";
import { usePageState } from "./context";

const MAX_SHOWN = 5;

function isAwarenessUser(value: unknown): value is AwarenessUser {
	if (typeof value !== "object" || value === null) return false;
	const user = value as Record<string, unknown>;
	return (
		typeof user.id === "string" &&
		typeof user.name === "string" &&
		typeof user.color === "string"
	);
}

// Other people in the document, one entry per person even with several tabs open.
export function otherUsers(
	states: Map<number, Record<string, unknown>>,
	selfId: string,
): AwarenessUser[] {
	const seen = new Map<string, AwarenessUser>();
	for (const state of states.values()) {
		const user = state.user;
		if (!isAwarenessUser(user) || user.id === selfId || seen.has(user.id))
			continue;
		seen.set(user.id, user);
	}
	return [...seen.values()];
}

function useOtherUsers(provider: HocuspocusProvider | null, selfId: string) {
	const [users, setUsers] = useState<AwarenessUser[]>([]);
	useEffect(() => {
		const awareness = provider?.awareness;
		if (!awareness) {
			setUsers([]);
			return;
		}
		const update = () => setUsers(otherUsers(awareness.getStates(), selfId));
		update();
		awareness.on("change", update);
		return () => awareness.off("change", update);
	}, [provider, selfId]);
	return users;
}

function initials(name: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	const letters = parts.length > 1 ? [parts[0], parts.at(-1)] : [parts[0]];
	return (
		letters
			.map((part) => part?.[0] ?? "")
			.join("")
			.toUpperCase() || "?"
	);
}

export function Presence() {
	const { userId } = useProject();
	const { provider } = usePageState();
	const users = useOtherUsers(provider, userId);
	if (users.length === 0) return null;
	const shown = users.slice(0, MAX_SHOWN);
	const hidden = users.length - shown.length;
	const names = users.map((user) => user.name).join(", ");
	return (
		<ul aria-label={`Also here: ${names}`} className="flex -space-x-1.5">
			{shown.map((user) => (
				<li
					key={user.id}
					title={user.name}
					className="flex size-7 items-center justify-center rounded-full text-xs font-semibold text-white ring-2 ring-paper"
					style={{ backgroundColor: user.color }}
				>
					{initials(user.name)}
				</li>
			))}
			{hidden > 0 ? (
				<li
					title={names}
					className="flex size-7 items-center justify-center rounded-full bg-rule text-xs text-ink-soft ring-2 ring-paper"
				>
					+{hidden}
				</li>
			) : null}
		</ul>
	);
}
