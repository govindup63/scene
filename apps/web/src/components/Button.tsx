import type { ComponentPropsWithRef, ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "md" | "sm";

export function buttonClass({
	variant = "secondary",
	size = "md",
	iconOnly = false,
}: {
	variant?: ButtonVariant;
	size?: ButtonSize;
	iconOnly?: boolean;
} = {}): string {
	return [
		"btn",
		`btn-${variant}`,
		size === "sm" ? "btn-sm" : null,
		iconOnly ? "btn-icon" : null,
	]
		.filter(Boolean)
		.join(" ");
}

export type ButtonProps = ComponentPropsWithRef<"button"> & {
	variant?: ButtonVariant;
	size?: ButtonSize;
	// A Lucide icon, drawn before the label.
	icon?: ReactNode;
};

export function Button({
	variant,
	size,
	icon,
	className = "",
	type = "button",
	children,
	...props
}: ButtonProps) {
	return (
		<button
			type={type}
			className={`${buttonClass({ variant, size })} ${className}`}
			{...props}
		>
			{icon ? (
				<span aria-hidden className="contents">
					{icon}
				</span>
			) : null}
			{children}
		</button>
	);
}
