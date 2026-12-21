import {
	Background,
	BackgroundVariant,
	Panel,
	useReactFlow,
	useViewportStore,
	type Viewport,
} from "@xyflow/react";
import { Maximize, Minus, Plus } from "lucide-react";
import { buttonClass } from "../../components/Button";
import { IconButton } from "../../components/IconButton";
import { Tooltip } from "../../components/Tooltip";

// The grid is full strength down to this zoom and gone by the second, where its dots would crowd
// into a grey haze.
const FULL_GRID = 0.6;
const NO_GRID = 0.2;

// A board opens as large as it can. The bottom keeps more room because the tools float there.
export const FIT_PADDING = {
	top: "5%",
	right: "5%",
	bottom: "14%",
	left: "5%",
} as const;

export function gridOpacity(zoom: number): number {
	return Math.min(1, Math.max(0, (zoom - NO_GRID) / (FULL_GRID - NO_GRID)));
}

export function zoomPercent(zoom: number): string {
	return `${Math.round(zoom * 100)}%`;
}

// The viewport at `zoom` that keeps the board point in the middle of a view of this size where it is.
export function zoomAbout(
	viewport: Viewport,
	width: number,
	height: number,
	zoom: number,
): Viewport {
	const centre = {
		x: (width / 2 - viewport.x) / viewport.zoom,
		y: (height / 2 - viewport.y) / viewport.zoom,
	};
	return {
		x: width / 2 - centre.x * zoom,
		y: height / 2 - centre.y * zoom,
		zoom,
	};
}

function motion(): { duration: number } {
	const reduced = window.matchMedia?.(
		"(prefers-reduced-motion: reduce)",
	).matches;
	return { duration: reduced ? 0 : 180 };
}

// Reads the zoom itself, so zooming redraws only the grid and the cluster, not the board.
export function DotGrid() {
	const zoom = useViewportStore((state) => state.transform[2]);
	const strength = Math.round(gridOpacity(zoom) * 100);
	return (
		<Background
			variant={BackgroundVariant.Dots}
			gap={24}
			size={1.5}
			bgColor="var(--color-canvas)"
			// Fainter than a control's edge: rule-strong is set dark enough to bound inputs.
			color={`color-mix(in srgb, color-mix(in srgb, var(--color-rule-strong) 45%, var(--color-canvas)) ${strength}%, transparent)`}
		/>
	);
}

const icon = { size: 18, strokeWidth: 1.5 } as const;

export function ZoomCluster() {
	const { zoomIn, zoomOut, setViewport, getViewport, fitView } = useReactFlow();
	const zoom = useViewportStore((state) => state.transform[2]);
	const width = useViewportStore((state) => state.width);
	const height = useViewportStore((state) => state.height);
	return (
		<Panel position="bottom-right">
			<fieldset className="layer-raised flex items-center gap-0.5 p-1">
				<legend className="sr-only">Zoom</legend>
				<IconButton
					label="Zoom out"
					tooltipSide="top"
					icon={<Minus {...icon} />}
					onClick={() => void zoomOut(motion())}
				/>
				<Tooltip content="Reset to 100%" side="top">
					<button
						type="button"
						aria-label="Reset zoom to 100%"
						data-testid="zoom-level"
						className={`${buttonClass({ variant: "ghost" })} w-14 px-0 tabular-nums`}
						onClick={() =>
							void setViewport(
								zoomAbout(getViewport(), width, height, 1),
								motion(),
							)
						}
					>
						{zoomPercent(zoom)}
					</button>
				</Tooltip>
				<IconButton
					label="Zoom in"
					tooltipSide="top"
					icon={<Plus {...icon} />}
					onClick={() => void zoomIn(motion())}
				/>
				<span aria-hidden className="mx-0.5 h-5 w-px bg-rule" />
				<IconButton
					label="Fit everything in view"
					tooltipSide="top"
					icon={<Maximize {...icon} />}
					onClick={() =>
						void fitView({ padding: FIT_PADDING, maxZoom: 1, ...motion() })
					}
				/>
			</fieldset>
		</Panel>
	);
}
