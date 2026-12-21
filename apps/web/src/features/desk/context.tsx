import { createContext, useContext } from "react";
import type { BoardStore } from "./store";

export interface DeskContextValue {
	store: BoardStore;
	boardId: string;
	canEdit: boolean;
	// The text item that should take focus when it mounts (set right after creating it).
	focusId: string | null;
	clearFocus: () => void;
}

export const DeskContext = createContext<DeskContextValue | null>(null);

export function useDesk(): DeskContextValue {
	const value = useContext(DeskContext);
	if (!value) throw new Error("useDesk must be used inside a board");
	return value;
}
