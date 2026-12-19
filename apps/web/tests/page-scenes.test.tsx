import { listScenes } from "@scene/script";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { currentSceneIndex, SceneList } from "../src/features/page/SceneList";
import { el } from "./page-helpers";

const script = [
	el("action", "Cold open."),
	el("scene_heading", "INT. KITCHEN - NIGHT"),
	el("action", "Rain."),
	el("scene_heading", "EXT. ROOF - DAY"),
	el("action", "Wind."),
	el("scene_heading", ""),
];

describe("currentSceneIndex", () => {
	it("finds the scene holding an element", () => {
		const scenes = listScenes(script);
		expect(currentSceneIndex(scenes, 0)).toBe(-1);
		expect(currentSceneIndex(scenes, 1)).toBe(0);
		expect(currentSceneIndex(scenes, 2)).toBe(0);
		expect(currentSceneIndex(scenes, 4)).toBe(1);
		expect(currentSceneIndex(scenes, 5)).toBe(2);
	});
});

describe("SceneList", () => {
	const scenes = listScenes([...script, el("scene_heading", "THE DREAM")]);
	const lengths = [4, 1, 10, 16];

	it("lists every scene with its number, tag, location, time, and length, and jumps on click", () => {
		const onSelect = vi.fn();
		render(
			<SceneList
				scenes={scenes}
				lengths={lengths}
				current={1}
				onSelect={onSelect}
			/>,
		);
		const items = screen.getAllByRole("button");
		expect(items.map((item) => item.getAttribute("aria-label"))).toEqual([
			"Scene 1, INT. KITCHEN - NIGHT, 4/8 page",
			"Scene 2, EXT. ROOF - DAY, 1/8 page",
			"Scene 3, Untitled scene, 1 2/8 pages",
			"Scene 4, THE DREAM, 2 pages",
		]);
		const kitchen = within(items[0] as HTMLElement);
		expect(kitchen.getByText("INT")).toBeInTheDocument();
		expect(kitchen.getByText("KITCHEN")).toHaveClass("font-script");
		expect(kitchen.getByText("NIGHT")).toHaveClass("text-muted");
		expect(kitchen.getByText("4/8")).toBeInTheDocument();
		// A heading that does not parse is shown whole.
		expect(within(items[3] as HTMLElement).getByText("THE DREAM")).toHaveClass(
			"font-script",
		);
		expect(items[1]).toHaveAttribute("aria-current", "location");
		expect(items[1]).toHaveClass("bg-mark-tint", "shadow-mark-edge");
		expect(items[0]).not.toHaveAttribute("aria-current");
		fireEvent.click(items[0] as HTMLElement);
		expect(onSelect).toHaveBeenCalledWith(1);
	});

	it("moves the mark at once, so two rows never look current together", () => {
		const { rerender } = render(
			<SceneList
				scenes={scenes}
				lengths={lengths}
				current={0}
				onSelect={() => {}}
			/>,
		);
		rerender(
			<SceneList
				scenes={scenes}
				lengths={lengths}
				current={1}
				onSelect={() => {}}
			/>,
		);
		const items = screen.getAllByRole("button");
		expect(
			items.filter((item) => item.getAttribute("aria-current")),
		).toHaveLength(1);
		// Only hovering fades in; a row that stops being current loses the mark in one step.
		for (const item of items)
			expect(item.className).not.toMatch(/(^|\s)transition-colors/);
	});

	it("says when there are no scenes yet", () => {
		render(
			<SceneList scenes={[]} lengths={[]} current={-1} onSelect={() => {}} />,
		);
		expect(screen.getByText(/No scenes yet/)).toBeInTheDocument();
	});
});
