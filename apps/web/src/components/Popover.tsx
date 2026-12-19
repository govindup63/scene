import * as RadixPopover from "@radix-ui/react-popover";
import type { ComponentPropsWithRef } from "react";
import { usePortalContainer } from "./portal";

export const Popover = RadixPopover.Root;
export const PopoverTrigger = RadixPopover.Trigger;
export const PopoverClose = RadixPopover.Close;

export function PopoverContent({
	align = "center",
	sideOffset = 6,
	className = "",
	...props
}: ComponentPropsWithRef<typeof RadixPopover.Content>) {
	const container = usePortalContainer();
	return (
		<RadixPopover.Portal container={container}>
			<RadixPopover.Content
				align={align}
				sideOffset={sideOffset}
				collisionPadding={8}
				className={`layer-raised z-menu animate-enter p-2 ${className}`}
				{...props}
			/>
		</RadixPopover.Portal>
	);
}
