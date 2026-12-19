import type { CharacterFrameDeskItem, DeskItem } from "../desk/store";

export type DocumentEntry =
	| { kind: "item"; item: DeskItem }
	| {
			kind: "character";
			item: CharacterFrameDeskItem;
			members: DeskItem[];
	  };

// Document view reads the board in order, with each character as a heading followed by the
// items that belong to them. Items of a character whose frame is not on this board stay where
// they are. Arrows only make sense on the board, so the document leaves them out.
export function documentEntries(items: DeskItem[]): DocumentEntry[] {
	const framed = new Set(
		items.flatMap((item) =>
			item.type === "character" ? [item.characterRef] : [],
		),
	);
	const entries: DocumentEntry[] = [];
	for (const item of items) {
		if (item.type === "arrow") continue;
		if (item.type === "character") {
			entries.push({
				kind: "character",
				item,
				members: items.filter(
					(member) =>
						member.type !== "character" &&
						member.characterId === item.characterRef,
				),
			});
		} else if (item.characterId === null || !framed.has(item.characterId)) {
			entries.push({ kind: "item", item });
		}
	}
	return entries;
}
