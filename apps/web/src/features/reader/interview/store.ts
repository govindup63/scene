import { useEffect, useRef, useSyncExternalStore } from "react";
import { requestAskFocus } from "../shortcut";

// Which character the Reader panel is interviewing in each project, in this tab. Null is the
// ordinary Reader view.
const targets = new Map<string, string>();
const listeners = new Set<() => void>();
// The Script and the Desk each open their panel when an interview starts.
const openers = new Set<{ current: (projectId: string) => void }>();

function changed() {
	for (const listener of listeners) listener();
}

// The field to focus is the one that shows once the panel has changed view, not the one
// showing now.
function focusNextField() {
	setTimeout(requestAskFocus, 0);
}

export function interviewTarget(projectId: string): string | null {
	return targets.get(projectId) ?? null;
}

export function openInterview(projectId: string, characterId: string) {
	targets.set(projectId, characterId);
	changed();
	for (const opener of openers) opener.current(projectId);
	focusNextField();
}

export function closeInterview(projectId: string) {
	if (!targets.delete(projectId)) return;
	changed();
	focusNextField();
}

export function useInterviewTarget(projectId: string): string | null {
	return useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		() => interviewTarget(projectId),
	);
}

// Calls `open` when an interview starts in this project, so the panel showing it is open.
export function useOpenForInterview(projectId: string, open: () => void) {
	const ref = useRef((_: string) => {});
	ref.current = (started: string) => {
		if (started === projectId) open();
	};
	useEffect(() => {
		openers.add(ref);
		return () => {
			openers.delete(ref);
		};
	}, []);
}
