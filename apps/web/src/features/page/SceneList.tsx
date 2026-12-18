import type { SceneInfo } from "@scene/script";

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

export function SceneList({
	scenes,
	current,
	onSelect,
}: {
	scenes: SceneInfo[];
	current: number;
	onSelect: (elementIndex: number) => void;
}) {
	if (scenes.length === 0) {
		return (
			<p className="px-3 py-2 text-sm text-muted">
				No scenes yet. Start a line with INT. or EXT. to add one.
			</p>
		);
	}
	return (
		<ol className="flex flex-col gap-0.5">
			{scenes.map((scene, i) => (
				<li key={scene.elementIndex}>
					<button
						type="button"
						onClick={() => onSelect(scene.elementIndex)}
						aria-current={i === current ? "location" : undefined}
						className={`flex w-full gap-2 rounded-md px-3 py-1.5 text-left text-sm ${i === current ? "bg-accent-soft text-ink" : "text-ink-soft hover:bg-rule/50 hover:text-ink"}`}
					>
						<span className="w-6 shrink-0 text-right text-muted tabular-nums">
							{i + 1}
						</span>
						<span className="min-w-0 truncate uppercase">
							{scene.heading.trim() || "Untitled scene"}
						</span>
					</button>
				</li>
			))}
		</ol>
	);
}
