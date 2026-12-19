import { createContext, useContext } from "react";

// Menus, popovers, and tooltips opened inside a dialog are portalled into the dialog itself, so
// they stack above it instead of under it.
export const PortalContainer = createContext<HTMLElement | null>(null);

export function usePortalContainer(): HTMLElement | undefined {
	return useContext(PortalContainer) ?? undefined;
}
