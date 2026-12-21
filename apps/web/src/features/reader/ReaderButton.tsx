import { Glasses } from "lucide-react";
import { Link } from "react-router";
import { IconButton } from "../../components/IconButton";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "../../components/Popover";
import { READER_SHORTCUT } from "../page/shortcuts";
import type { ReaderPresence } from "./state";

const icon = { size: 16, strokeWidth: 1.5 } as const;

// The glasses in the Script toolbar and the Desk's board bar. With no model connected it is not
// there at all, except for admins, who get a popover saying how to connect one.
export function ReaderButton({
	presence,
	pressed,
	onToggle,
	setupOpen,
	onSetupOpenChange,
	count = 0,
}: {
	presence: ReaderPresence;
	pressed: boolean;
	onToggle: () => void;
	setupOpen: boolean;
	onSetupOpenChange: (open: boolean) => void;
	// How many notes are open in the script, shown on the button.
	count?: number;
}) {
	if (presence === "none") return null;
	if (presence === "setup") {
		return (
			<Popover open={setupOpen} onOpenChange={onSetupOpenChange}>
				<PopoverTrigger asChild>
					<IconButton
						label="Reader"
						shortcut={READER_SHORTCUT}
						size="sm"
						icon={<Glasses {...icon} />}
					/>
				</PopoverTrigger>
				<PopoverContent align="end" className="flex w-72 flex-col gap-2 p-4">
					<p className="text-body text-ink">
						No model is connected, so the Reader is off for everyone here.
					</p>
					<Link
						to="/admin#reader"
						className="self-start rounded-control text-body text-ink underline decoration-rule-strong underline-offset-2 hover:decoration-ink"
					>
						Connect one on the admin page
					</Link>
				</PopoverContent>
			</Popover>
		);
	}
	return (
		<IconButton
			label={count > 0 ? `Reader, ${count} open notes` : "Reader"}
			shortcut={READER_SHORTCUT}
			size="sm"
			aria-pressed={pressed}
			onClick={onToggle}
			icon={
				<span className="relative flex">
					<Glasses {...icon} />
					{count > 0 ? (
						<span className="absolute -top-2 -right-2.5 min-w-4 rounded-control bg-surface px-0.5 text-center text-small text-ink tabular-nums">
							{count}
						</span>
					) : null}
				</span>
			}
		/>
	);
}
