import { plainText, type SceneInfo, type ScriptElement } from "./types";
import { normalizeCharacterName } from "./typing";

export function listScenes(elements: ScriptElement[]): SceneInfo[] {
	const scenes: SceneInfo[] = [];
	elements.forEach((element, elementIndex) => {
		if (element.type !== "scene_heading") return;
		scenes.push({
			index: scenes.length,
			elementIndex,
			heading: plainText(element.content),
		});
	});
	return scenes;
}

/** The scene holding an element: `start` is its heading (or 0 before the first heading), `end` is exclusive. */
export function sceneAt(
	elements: ScriptElement[],
	elementIndex: number,
): { start: number; end: number; characters: string[] } {
	if (elements.length === 0) return { start: 0, end: 0, characters: [] };
	const at = Math.min(Math.max(elementIndex, 0), elements.length - 1);
	let start = at;
	while (start > 0 && elements[start]?.type !== "scene_heading") start--;
	let end = at + 1;
	while (end < elements.length && elements[end]?.type !== "scene_heading")
		end++;
	const characters: string[] = [];
	for (const element of elements.slice(start, end)) {
		if (element.type !== "character") continue;
		const name = normalizeCharacterName(plainText(element.content));
		if (name !== "" && !characters.includes(name)) characters.push(name);
	}
	return { start, end, characters };
}

const LOCATION_PREFIX = /^(INT\.?\/EXT|INT|EXT|EST|I\/E)\.?\s+/i;

export function locations(elements: ScriptElement[]): string[] {
	const found: string[] = [];
	for (const element of elements) {
		if (element.type !== "scene_heading") continue;
		const heading = plainText(element.content)
			.trim()
			.replace(LOCATION_PREFIX, "");
		const dash = heading.lastIndexOf(" - ");
		const location = (dash === -1 ? heading : heading.slice(0, dash))
			.trim()
			.toUpperCase();
		if (location !== "" && !found.includes(location)) found.push(location);
	}
	return found;
}
