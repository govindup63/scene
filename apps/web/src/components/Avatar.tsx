import { REVISION_COLORS } from "./revision";

// Ink is for strokes, not people, so a person gets one of the paper colours.
const PEOPLE_COLORS = REVISION_COLORS.filter((color) => color.name !== "Ink");

export function initials(name: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	const letters = parts.length > 1 ? [parts[0], parts.at(-1)] : [parts[0]];
	return (
		letters
			.map((part) => part?.[0] ?? "")
			.join("")
			.toUpperCase() || "?"
	);
}

// djb2 of the id, so a person keeps their colour on every device.
export function revisionColor(id: string): string {
	let hash = 5381;
	for (let i = 0; i < id.length; i++)
		hash = ((hash << 5) + hash + id.charCodeAt(i)) | 0;
	const color = PEOPLE_COLORS[Math.abs(hash) % PEOPLE_COLORS.length];
	return color?.value ?? "var(--color-rev-blue)";
}

export function Avatar({
	id,
	name,
	size = "md",
	className = "",
}: {
	id: string;
	name: string;
	// md is 28 px, for the top bar; sm is 20 px, for lists.
	size?: "md" | "sm";
	className?: string;
}) {
	const color = revisionColor(id);
	// A tint of the colour with an edge in the colour itself keeps ink initials readable on every
	// revision colour in both themes.
	return (
		<span
			role="img"
			aria-label={name}
			className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-ink select-none ${size === "sm" ? "size-5 text-[10px]" : "size-7 text-small"} ${className}`}
			style={{
				backgroundColor: `color-mix(in srgb, ${color} 24%, var(--color-raised))`,
				boxShadow: `inset 0 0 0 1.5px ${color}`,
			}}
		>
			{initials(name)}
		</span>
	);
}
