import * as RadixMenu from "@radix-ui/react-dropdown-menu";
import { Check } from "lucide-react";
import type { ComponentPropsWithRef, ReactNode } from "react";
import { Shortcut } from "./KeyCap";
import { usePortalContainer } from "./portal";

export const Menu = RadixMenu.Root;
export const MenuTrigger = RadixMenu.Trigger;
export const MenuGroup = RadixMenu.Group;
export const MenuRadioGroup = RadixMenu.RadioGroup;

export function MenuContent({
	align = "end",
	sideOffset = 6,
	className = "",
	...props
}: ComponentPropsWithRef<typeof RadixMenu.Content>) {
	const container = usePortalContainer();
	return (
		<RadixMenu.Portal container={container}>
			<RadixMenu.Content
				align={align}
				sideOffset={sideOffset}
				collisionPadding={8}
				className={`menu-content ${className}`}
				{...props}
			/>
		</RadixMenu.Portal>
	);
}

export function MenuItem({
	danger = false,
	icon,
	shortcut,
	className = "",
	children,
	...props
}: ComponentPropsWithRef<typeof RadixMenu.Item> & {
	danger?: boolean;
	icon?: ReactNode;
	shortcut?: string;
}) {
	const classes = `menu-item ${danger ? "menu-item-danger" : ""} ${className}`;
	if (props.asChild) {
		return (
			<RadixMenu.Item className={classes} {...props}>
				{children}
			</RadixMenu.Item>
		);
	}
	return (
		<RadixMenu.Item className={classes} {...props}>
			{icon ? (
				<span aria-hidden className="flex text-ink-2">
					{icon}
				</span>
			) : null}
			<span className="flex-1">{children}</span>
			{shortcut ? <Shortcut keys={shortcut} className="ml-6" /> : null}
		</RadixMenu.Item>
	);
}

// One of a set of exclusive choices, with a check beside the chosen one.
export function MenuRadioItem({
	className = "",
	children,
	...props
}: ComponentPropsWithRef<typeof RadixMenu.RadioItem>) {
	return (
		<RadixMenu.RadioItem className={`menu-item ${className}`} {...props}>
			<span aria-hidden className="flex w-4 text-ink-2">
				<RadixMenu.ItemIndicator>
					<Check size={16} strokeWidth={1.5} />
				</RadixMenu.ItemIndicator>
			</span>
			<span className="flex-1">{children}</span>
		</RadixMenu.RadioItem>
	);
}

export function MenuLabel({
	className = "",
	...props
}: ComponentPropsWithRef<typeof RadixMenu.Label>) {
	return (
		<RadixMenu.Label
			className={`px-2.5 pt-1.5 pb-1 text-small text-muted ${className}`}
			{...props}
		/>
	);
}

export function MenuSeparator() {
	return <RadixMenu.Separator className="-mx-1 my-1 h-px bg-rule" />;
}
