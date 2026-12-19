import type { ComponentPropsWithRef, ReactNode } from "react";
import { type ButtonSize, type ButtonVariant, buttonClass } from "./Button";
import { Tooltip } from "./Tooltip";

export type IconButtonProps = Omit<
	ComponentPropsWithRef<"button">,
	"children" | "aria-label"
> & {
	// The accessible name, also shown in the tooltip.
	label: string;
	// A Lucide icon: 16 px in controls, 18 px in toolbars.
	icon: ReactNode;
	shortcut?: string;
	variant?: ButtonVariant;
	size?: ButtonSize;
	tooltipSide?: "top" | "right" | "bottom" | "left";
};

export function IconButton({
	label,
	icon,
	shortcut,
	variant = "ghost",
	size,
	tooltipSide,
	className = "",
	type = "button",
	...props
}: IconButtonProps) {
	return (
		<Tooltip content={label} shortcut={shortcut} side={tooltipSide}>
			<button
				type={type}
				aria-label={label}
				className={`${buttonClass({ variant, size, iconOnly: true })} ${className}`}
				{...props}
			>
				<span aria-hidden className="contents">
					{icon}
				</span>
			</button>
		</Tooltip>
	);
}
