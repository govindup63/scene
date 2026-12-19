import type { SceneInfo } from "@scene/script";
import { parseSceneHeading } from "./heading";
import { formatEighths } from "./pagination";

// Index into `scenes` of the scene holding an element, or -1 before the first heading.
export function currentSceneIndex(
	scenes: SceneInfo[],
	elementIndex: number,
): number {
	let current = -1;
	for (const [i, scene] of scenes.entries()) {
		if (scene.elementIndex > elementIndex) break;
		current = i;
	}
	return current;
}

function SceneRow({
	number,
	heading,
	eighths,
	current,
}: {
	number: number;
	heading: string;
	eighths: number;
	current: boolean;
}) {
	const parts = parseSceneHeading(heading);
	const quiet = current ? "text-ink-2" : "text-muted";
	return (
		<>
			<span
				className={`w-6 shrink-0 pt-px text-right text-small tabular-nums ${quiet}`}
			>
				{number}
			</span>
			<span className="flex min-w-0 flex-1 flex-col gap-0.5">
				<span className="truncate font-script text-label uppercase">
					{parts ? parts.location : heading.trim() || "Untitled scene"}
				</span>
				<span className="flex items-center gap-2 text-small">
					{parts ? (
						<>
							<span className="rounded-control border border-rule-strong/50 px-1 text-small leading-4 font-medium text-ink-2">
								{parts.tag}
							</span>
							{parts.time ? (
								<span className={`min-w-0 truncate ${quiet}`}>
									{parts.time}
								</span>
							) : null}
						</>
					) : null}
					<span className={`ml-auto shrink-0 tabular-nums ${quiet}`}>
						{formatEighths(eighths)}
					</span>
				</span>
			</span>
		</>
	);
}

export function SceneList({
	scenes,
	lengths,
	current,
	onSelect,
}: {
	scenes: SceneInfo[];
	// Each scene's length in eighths of a page.
	lengths: number[];
	current: number;
	onSelect: (elementIndex: number) => void;
}) {
	if (scenes.length === 0) {
		return (
			<p className="px-3 py-2 text-body text-muted">
				No scenes yet. Start a line with INT. or EXT. to add one.
			</p>
		);
	}
	return (
		<ol className="flex flex-col gap-px">
			{scenes.map((scene, i) => {
				const eighths = lengths[i] ?? 1;
				const heading = scene.heading.trim() || "Untitled scene";
				return (
					<li key={scene.elementIndex}>
						<button
							type="button"
							onClick={() => onSelect(scene.elementIndex)}
							aria-current={i === current ? "location" : undefined}
							aria-label={`Scene ${i + 1}, ${heading}, ${formatEighths(eighths)} ${eighths > 8 ? "pages" : "page"}`}
							className={`flex w-full gap-2 rounded-control py-2 pr-3 pl-1 text-left hover:transition-colors hover:duration-press ${i === current ? "rounded-l-none bg-mark-tint text-ink shadow-mark-edge" : "text-ink hover:bg-ink/6"}`}
						>
							<SceneRow
								number={i + 1}
								heading={scene.heading}
								eighths={eighths}
								current={i === current}
							/>
						</button>
					</li>
				);
			})}
		</ol>
	);
}
