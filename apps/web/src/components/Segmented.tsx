import {
	type ReactNode,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { NavLink, useLocation } from "react-router";
import { Tooltip } from "./Tooltip";

export type SegmentedSize = "md" | "sm";

export interface SegmentedOption<T extends string> {
	value: T;
	label: string;
	// With an icon, the option shows only the icon and its label becomes the tooltip.
	icon?: ReactNode;
	tooltip?: string;
}

const track =
	"relative inline-flex shrink-0 items-center rounded-control bg-ink/6 p-0.5";

function itemClass(size: SegmentedSize, iconOnly: boolean, selected: boolean) {
	const box =
		size === "sm"
			? iconOnly
				? "h-6 w-7"
				: "h-6 px-2.5"
			: iconOnly
				? "h-7 w-8"
				: "h-7 px-3";
	return `relative flex items-center justify-center rounded-control text-label transition-colors duration-menu ${box} ${selected ? "text-ink" : "text-ink-2 hover:text-ink"}`;
}

// The selected segment sits on a raised block that slides between segments. It measures from
// its own parent, which is not yet attached to a ref when this child's first layout effect runs.
function Indicator({ selectedKey }: { selectedKey: string }) {
	const self = useRef<HTMLSpanElement>(null);
	const [box, setBox] = useState<{ left: number; width: number } | null>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: measures again when the selection moves
	useLayoutEffect(() => {
		const frame = self.current?.parentElement;
		if (!frame) return;
		const measure = () => {
			const selected = frame.querySelector<HTMLElement>(
				'[data-selected], [aria-current="page"]',
			);
			setBox(
				selected
					? { left: selected.offsetLeft, width: selected.offsetWidth }
					: null,
			);
		};
		measure();
		if (typeof ResizeObserver === "undefined") return;
		// Widths change once the interface font has loaded.
		const observer = new ResizeObserver(measure);
		observer.observe(frame);
		return () => observer.disconnect();
	}, [selectedKey]);
	return (
		<span
			ref={self}
			aria-hidden
			className={`absolute inset-y-0.5 rounded-control border border-rule-strong bg-raised shadow-[0_1px_2px_rgb(0_0_0/0.06)] transition-[left,width] duration-menu ease-standard ${box ? "" : "hidden"}`}
			style={box ? { left: box.left, width: box.width } : undefined}
		/>
	);
}

export function Segmented<T extends string>({
	label,
	value,
	onValueChange,
	options,
	size = "md",
	className = "",
}: {
	label: string;
	value: T;
	onValueChange: (value: T) => void;
	options: SegmentedOption<T>[];
	size?: SegmentedSize;
	className?: string;
}) {
	const name = useId();
	return (
		<div
			role="radiogroup"
			aria-label={label}
			className={`${track} ${className}`}
		>
			<Indicator selectedKey={value} />
			{options.map((option) => {
				const checked = option.value === value;
				const iconOnly = Boolean(option.icon);
				const item = (
					<label
						key={option.value}
						data-selected={checked || undefined}
						className={itemClass(size, iconOnly, checked)}
					>
						<input
							type="radio"
							name={name}
							value={option.value}
							aria-label={iconOnly ? option.label : undefined}
							checked={checked}
							onChange={() => onValueChange(option.value)}
							className="absolute inset-0 cursor-pointer appearance-none rounded-control"
						/>
						{iconOnly ? (
							<span aria-hidden className="pointer-events-none flex">
								{option.icon}
							</span>
						) : (
							<span className="pointer-events-none">{option.label}</span>
						)}
					</label>
				);
				return iconOnly || option.tooltip ? (
					<Tooltip key={option.value} content={option.tooltip ?? option.label}>
						{item}
					</Tooltip>
				) : (
					item
				);
			})}
		</div>
	);
}

export interface SegmentedLink {
	to: string;
	label: string;
	end?: boolean;
}

// The same control for views that are places: each segment is a link, so the address changes.
export function SegmentedLinks({
	label,
	items,
	size = "md",
	className = "",
}: {
	label: string;
	items: SegmentedLink[];
	size?: SegmentedSize;
	className?: string;
}) {
	const location = useLocation();
	return (
		<nav aria-label={label} className={`${track} ${className}`}>
			<Indicator selectedKey={location.pathname} />
			{items.map((item) => (
				<NavLink
					key={item.to}
					to={item.to}
					end={item.end}
					className={({ isActive }) => itemClass(size, false, isActive)}
				>
					{item.label}
				</NavLink>
			))}
		</nav>
	);
}
