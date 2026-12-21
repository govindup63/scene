import * as RadixDialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { IconButton } from "./IconButton";
import { PortalContainer } from "./portal";
import { escapeLeftByToast } from "./toast";

// The control that opened the dialog. A dialog opened from a menu item goes back to the menu's
// trigger, since the item is gone by the time the dialog closes.
function opener(): HTMLElement | null {
	const active = document.activeElement;
	if (!(active instanceof HTMLElement) || active === document.body) return null;
	const menu = active.closest('[role="menu"]');
	if (menu?.id) {
		const trigger = document.querySelector(`[aria-controls="${menu.id}"]`);
		if (trigger instanceof HTMLElement) return trigger;
	}
	return active;
}

// Where focus lands on opening: the first field (the chosen option, for a radio group), else
// the primary action, else the dialog itself. Never the Close button, whose tooltip would then
// show before anyone asked for it.
function firstFocus(content: HTMLElement): HTMLElement {
	return (
		content.querySelector<HTMLElement>(
			'input:not([type="hidden"]):not([type="radio"]):not([disabled]):not([readonly]), input[type="radio"]:checked:not([disabled]), textarea:not([disabled]):not([readonly]), select:not([disabled])',
		) ??
		content.querySelector<HTMLElement>(".btn-primary:not([disabled])") ??
		content
	);
}

export function Dialog({
	open,
	onOpenChange,
	title,
	description,
	size = "md",
	children,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	description?: ReactNode;
	// md for forms and confirmations, lg for lists such as members.
	size?: "md" | "lg";
	children: ReactNode;
}) {
	const [content, setContent] = useState<HTMLDivElement | null>(null);
	const returnTo = useRef<HTMLElement | null>(null);
	// Noted while rendering the open dialog, before anything in it can take focus: a field with
	// autoFocus does so before Radix's own open handler would run.
	const wasOpen = useRef(false);
	if (open !== wasOpen.current) {
		wasOpen.current = open;
		if (open) returnTo.current = opener();
	}
	return (
		<RadixDialog.Root open={open} onOpenChange={onOpenChange}>
			<RadixDialog.Portal>
				<RadixDialog.Overlay className="fixed inset-0 z-dialog animate-fade-in bg-scrim" />
				<RadixDialog.Content
					ref={setContent}
					onOpenAutoFocus={(event) => {
						event.preventDefault();
						if (event.currentTarget instanceof HTMLElement)
							firstFocus(event.currentTarget).focus();
					}}
					onCloseAutoFocus={(event) => {
						event.preventDefault();
						if (returnTo.current?.isConnected) returnTo.current.focus();
					}}
					onKeyDown={(event) => {
						if (event.key === "Escape" && escapeLeftByToast(event.nativeEvent))
							onOpenChange(false);
					}}
					{...(description ? {} : { "aria-describedby": undefined })}
					className={`fixed inset-x-0 top-[10vh] z-dialog mx-auto max-h-[80vh] outline-none w-[calc(100%-2rem)] animate-dialog-enter overflow-y-auto rounded-dialog border border-rule bg-raised p-6 text-ink shadow-overlay ${size === "lg" ? "max-w-2xl" : "max-w-md"}`}
				>
					<PortalContainer.Provider value={content}>
						<div className="pr-8">
							<RadixDialog.Title className="text-title">
								{title}
							</RadixDialog.Title>
							{description ? (
								<RadixDialog.Description className="mt-1 text-ink-2">
									{description}
								</RadixDialog.Description>
							) : null}
						</div>
						<div className="mt-6">{children}</div>
						<RadixDialog.Close asChild>
							<IconButton
								label="Close"
								shortcut="Escape"
								icon={<X size={16} strokeWidth={1.5} />}
								size="sm"
								className="absolute top-4 right-4"
							/>
						</RadixDialog.Close>
					</PortalContainer.Provider>
				</RadixDialog.Content>
			</RadixDialog.Portal>
		</RadixDialog.Root>
	);
}
