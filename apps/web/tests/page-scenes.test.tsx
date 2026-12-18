import { listScenes } from "@scene/script";
import { fireEvent, render, screen } from "@testing-library/react";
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
	it("lists every scene heading in order, marks the current one, and jumps on click", () => {
		const onSelect = vi.fn();
		render(
			<SceneList scenes={listScenes(script)} current={1} onSelect={onSelect} />,
		);
		const items = screen.getAllByRole("button");
		expect(items.map((item) => item.textContent)).toEqual([
			"1INT. KITCHEN - NIGHT",
			"2EXT. ROOF - DAY",
			"3Untitled scene",
		]);
		expect(items[1]).toHaveAttribute("aria-current", "location");
		expect(items[0]).not.toHaveAttribute("aria-current");
		fireEvent.click(items[0] as HTMLElement);
		expect(onSelect).toHaveBeenCalledWith(1);
	});

	it("says when there are no scenes yet", () => {
		render(<SceneList scenes={[]} current={-1} onSelect={() => {}} />);
		expect(screen.getByText(/No scenes yet/)).toBeInTheDocument();
	});
});
