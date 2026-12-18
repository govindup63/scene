import { ExportMenu } from "../page/io";
import { Presence } from "../page/presence";

// Plug points in the project header, filled while the Page is open.
export function PresenceSlot() {
	return <Presence />;
}

export function ExportSlot() {
	return <ExportMenu />;
}
