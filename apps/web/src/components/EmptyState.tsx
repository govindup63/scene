import type { ReactNode } from "react";

// One line saying what this place is for, and one action.
export function EmptyState({
	children,
	action,
	className = "",
}: {
	children: ReactNode;
	action?: ReactNode;
	className?: string;
}) {
	return (
		<div
			className={`flex flex-col items-center gap-4 px-6 py-16 text-center ${className}`}
		>
			<p className="text-ink-2">{children}</p>
			{action}
		</div>
	);
}
