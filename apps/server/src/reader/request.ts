import type { ReaderModel } from "./model/types";

// Who asked, for which project, and the model to ask: everything a feature needs once the route
// has checked the caller's role, the connection, the switch, and the limit.
export interface ReaderRequest {
	projectId: string;
	user: { id: string; name: string };
	model: ReaderModel;
	transcriptionModel: string | null;
	usageEntry: { projectId: string; userId: string; model: string };
}
