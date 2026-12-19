import type { ReactNode } from "react";
import { IconButton } from "../../components/IconButton";
import {
	REVISION_COLORS,
	type RevisionColorName,
} from "../../components/revision";
import { Tooltip } from "../../components/Tooltip";
import { revisionValue } from "./colors";
import { TOOLS, type Tool, type ToolId } from "./tools";

// The swatches sit over the bar rather than at its side, so the bar never moves and never runs
// into the zoom cluster on a narrow window.
function Swatches({
	value,
	onChoose,
}: {
	value: RevisionColorName;
	onChoose: (name: RevisionColorName) => void;
}) {
	return (
		<fieldset className="layer-raised flex animate-enter items-center gap-1.5 px-2 py-1.5">
			<legend className="sr-only">Colour</legend>
			{REVISION_COLORS.map((color) => (
				<Tooltip key={color.name} content={color.name} side="top">
					<button
						type="button"
						aria-label={color.name}
						aria-pressed={value === color.name}
						onClick={() => onChoose(color.name)}
						className={`size-5 cursor-pointer rounded-full ring-1 ring-rule-strong transition-transform duration-press hover:scale-110 ${value === color.name ? "outline-2 outline-offset-2 outline-ink" : ""}`}
						style={{ backgroundColor: revisionValue(color.name) }}
					/>
				</Tooltip>
			))}
		</fieldset>
	);
}

export function BoardToolbar({
	tool,
	onTool,
	colors,
	children,
}: {
	tool: Tool;
	onTool: (id: ToolId) => void;
	// Shown while the active tool or the selection uses colour.
	colors: {
		value: RevisionColorName;
		onChoose: (name: RevisionColorName) => void;
	} | null;
	// Upload progress and errors, shown above the bar.
	children?: ReactNode;
}) {
	return (
		<div className="flex flex-col items-center gap-2">
			{children}
			{colors ? (
				<Swatches value={colors.value} onChoose={colors.onChoose} />
			) : null}
			<div
				role="toolbar"
				aria-label="Board tools"
				aria-orientation="horizontal"
				className="layer-raised flex items-center gap-0.5 p-1"
			>
				{TOOLS.map((t) => {
					const Icon = t.icon;
					const mode = t.id !== "character" && t.id !== "upload";
					return (
						<span key={t.id} className="contents">
							{t.id === "character" ? (
								<span aria-hidden className="mx-1 h-5 w-px bg-rule" />
							) : null}
							<IconButton
								label={t.label}
								shortcut={t.key}
								tooltipSide="top"
								icon={<Icon size={18} strokeWidth={1.5} />}
								aria-pressed={mode ? tool === t.id : undefined}
								onClick={() => onTool(t.id)}
								className="aria-pressed:bg-ink aria-pressed:text-on-ink aria-pressed:hover:bg-ink aria-pressed:hover:text-on-ink"
							/>
						</span>
					);
				})}
			</div>
		</div>
	);
}
