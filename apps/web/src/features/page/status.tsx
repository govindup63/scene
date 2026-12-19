import { CircleAlert, CloudOff } from "lucide-react";
import { Button } from "../../components/Button";
import type { SyncStatus } from "../../lib/collab";

const LABELS: Record<SyncStatus, string> = {
	saved: "Saved",
	saving: "Saving…",
	offline: "Offline (changes kept on this device)",
	connecting: "Connecting…",
	denied: "Not syncing",
};

const DOTS: Record<SyncStatus, string> = {
	saved: "bg-ok",
	saving: "bg-rev-goldenrod",
	offline: "bg-muted",
	connecting: "bg-muted",
	denied: "bg-danger",
};

export function SaveStatus({ status }: { status: SyncStatus }) {
	return (
		<span role="status" className="inline-flex items-center gap-2">
			<span aria-hidden className={`size-2 rounded-full ${DOTS[status]}`} />
			{LABELS[status]}
		</span>
	);
}

export function ConnectionNotice({
	status,
	deniedReason,
	onDownload,
}: {
	status: SyncStatus;
	deniedReason: string | null;
	onDownload: () => void;
}) {
	if (status === "offline") {
		return (
			<div
				role="alert"
				className="flex shrink-0 items-center justify-center gap-2 border-b border-rule bg-surface px-6 py-2 text-small text-ink"
			>
				<CloudOff
					aria-hidden
					size={16}
					strokeWidth={1.5}
					className="shrink-0 text-ink-2"
				/>
				You are offline. Keep writing: your changes are kept on this device and
				sent when the connection returns.
			</div>
		);
	}
	if (status === "denied") {
		return (
			<div
				role="alert"
				className="flex shrink-0 flex-wrap items-center justify-center gap-x-4 gap-y-2 border-b border-danger bg-surface px-6 py-2 text-small text-ink"
			>
				<span className="inline-flex items-center gap-2">
					<CircleAlert
						aria-hidden
						size={16}
						strokeWidth={1.5}
						className="shrink-0 text-danger"
					/>
					{deniedReason ?? "You no longer have access to this script."} Changes
					made here are not being sent.
				</span>
				<Button variant="secondary" size="sm" onClick={onDownload}>
					Download my copy (Fountain)
				</Button>
			</div>
		);
	}
	return null;
}
