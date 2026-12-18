import type { Db } from "../db/client";
import { forbidden } from "../errors";
import { findPendingInvitation } from "../routes/invitations";
import { getSettings } from "../settings";

// In invite-only mode a sign-up must carry a pending invitation token in X-Scene-Invite. An
// invitation bound to an email address only admits that address.
export async function checkSignUp(db: Db, request: Request): Promise<void> {
	const settings = await getSettings(db);
	if (settings.signupMode === "open") return;
	const token = request.headers.get("x-scene-invite");
	if (!token) throw forbidden("Sign-up on this instance needs an invitation");
	const invitation = await findPendingInvitation(db, token);
	if (!invitation) throw forbidden("This invitation is not valid");
	if (invitation.email) {
		const body = (await request
			.clone()
			.json()
			.catch(() => null)) as { email?: unknown } | null;
		const email = typeof body?.email === "string" ? body.email : "";
		if (email.toLowerCase() !== invitation.email.toLowerCase()) {
			throw forbidden("This invitation is for a different email address");
		}
	}
}
