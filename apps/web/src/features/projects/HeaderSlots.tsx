import { ExportMenu } from "../page/io";
import { Presence } from "../page/presence";

// Plug points in the project's bar, the same on the Page and the Desk.
export function PresenceSlot() {
	return <Presence />;
}

export function ExportSlot() {
	return <ExportMenu />;
}
