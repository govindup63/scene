import * as RadixTooltip from "@radix-ui/react-tooltip";
import type { ReactElement, ReactNode } from "react";
import { Shortcut } from "./KeyCap";
import { usePortalContainer } from "./portal";

export function Tooltip({
	content,
	shortcut,
	side = "bottom",
	children,
}: {
	content: ReactNode;
	// In the keymap form, such as "Mod-B".
	shortcut?: string;
	side?: "top" | "right" | "bottom" | "left";
	children: ReactElement;
}) {
	const container = usePortalContainer();
	return (
		<RadixTooltip.Provider delayDuration={400} skipDelayDuration={300}>
			<RadixTooltip.Root>
				<RadixTooltip.Trigger
					asChild
					// Focus that is not from the keyboard (given back after a click, or moved by a
					// script) does not open the tip; hovering still does.
					onFocus={(event) => {
						if (
							event.target instanceof Element &&
							!event.target.matches(":focus-visible")
						)
							event.preventDefault();
					}}
				>
					{children}
				</RadixTooltip.Trigger>
				<RadixTooltip.Portal container={container}>
					<RadixTooltip.Content
						side={side}
						sideOffset={6}
						collisionPadding={8}
						className="layer-raised z-menu flex animate-enter items-center gap-2 px-2 py-1 text-small text-ink"
					>
						{content}
						{shortcut ? <Shortcut keys={shortcut} /> : null}
					</RadixTooltip.Content>
				</RadixTooltip.Portal>
			</RadixTooltip.Root>
		</RadixTooltip.Provider>
	);
}
