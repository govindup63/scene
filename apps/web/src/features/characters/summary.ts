import { normalizeCharacterName } from "@scene/script";
import type { Character } from "../../lib/api-types";
import type { DeskItem, FileDeskItem } from "../desk/store";

export interface MarginEntry {
	// The name as it appears in the script's cues, normalised.
	name: string;
	character: Character | null;
	boardId: string | null;
	frameId: string | null;
	// True while the character's board has not been read yet.
	loading: boolean;
	notes: string[];
	images: FileDeskItem[];
}

export function findCharacter(
	characters: Character[],
	name: string,
): Character | null {
	return (
		characters.find(
			(character) => normalizeCharacterName(character.name) === name,
		) ?? null
	);
}

export function marginEntries(
	names: string[],
	characters: Character[],
	boards: ReadonlyMap<string, DeskItem[]>,
): MarginEntry[] {
	return names.map((name) => {
		const character = findCharacter(characters, name);
		const boardId = character?.boardId ?? null;
		const items = boardId ? boards.get(boardId) : undefined;
		const entry: MarginEntry = {
			name,
			character,
			boardId,
			frameId: null,
			loading: boardId !== null && items === undefined,
			notes: [],
			images: [],
		};
		if (!character || !items) return entry;
		for (const item of items) {
			if (item.type === "character") {
				if (item.characterRef === character.id) entry.frameId = item.id;
				continue;
			}
			if (item.characterId !== character.id) continue;
			if (item.type === "text") {
				const text = item.text.toString().trim();
				if (text !== "") entry.notes.push(text);
			} else if (item.type === "image") {
				entry.images.push(item);
			}
		}
		return entry;
	});
}

// "MEERA DAS" becomes "Meera Das", the way a writer would name the character on the Desk.
export function displayName(cueName: string): string {
	return cueName
		.toLowerCase()
		.replace(
			/(^|[\s-])(\p{L})/gu,
			(_match, before: string, letter: string) =>
				`${before}${letter.toUpperCase()}`,
		);
}
