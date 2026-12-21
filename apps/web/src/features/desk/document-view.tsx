import { ArrowDown, ArrowUp } from "lucide-react";
import { memo, useMemo } from "react";
import { revisionColor } from "../../components/Avatar";
import { EmptyState } from "../../components/EmptyState";
import { IconButton } from "../../components/IconButton";
import { api } from "../../lib/api";
import { CharacterName } from "../characters/frame";
import { type DocumentEntry, documentEntries } from "../characters/sections";
import { CardMark, ImageDescription } from "../reader/desk/marks";
import { DeskContext, type DeskContextValue, useDesk } from "./context";
import { AttachmentLink } from "./items/AttachmentNode";
import { AudioPlayer } from "./items/AudioPlayer";
import { BoundTextarea } from "./items/BoundTextarea";
import { DrawingSvg } from "./items/DrawingNode";
import { cardBody, cardSurface, frameClass } from "./items/ItemResizer";
import { LinkAddress, LinkTitle } from "./items/LinkNode";
import { NoteTag, noteClass } from "./items/TextNode";
import { type BoardStore, type DeskItem, useBoardItems } from "./store";

const noop = () => {};

function ItemBody({ item }: { item: DeskItem }) {
	const { store, canEdit } = useDesk();
	switch (item.type) {
		case "text":
			return (
				<div className={`${noteClass} ${frameClass(false)}`}>
					<NoteTag item={item} />
					<CardMark source={item.source} />
					<BoundTextarea
						text={item.text}
						label="Note"
						readOnly={!canEdit}
						onChange={(value) => store.setText(item.id, value)}
						className={`text-body ${item.source ? "pr-5" : ""}`}
					/>
				</div>
			);
		case "image":
			return (
				<>
					<a
						href={api.files.url(item.fileId)}
						target="_blank"
						rel="noreferrer"
						className={`block w-fit max-w-full border-rule ${cardSurface}`}
					>
						<img
							src={api.files.url(item.fileId)}
							alt={item.description || item.fileName}
							loading="lazy"
							className="block max-h-[70vh] max-w-full"
						/>
					</a>
					<ImageDescription item={item} />
				</>
			);
		case "audio":
			return (
				<AudioPlayer
					item={item}
					className={`h-72 border-rule ${cardSurface} ${cardBody}`}
				/>
			);
		case "attachment":
			return (
				<div className={`border-rule ${cardSurface} ${cardBody}`}>
					<AttachmentLink fileId={item.fileId} fileName={item.fileName} />
				</div>
			);
		case "link":
			return (
				<div
					className={`flex flex-col gap-1 ${frameClass(false)} ${cardSurface} ${cardBody}`}
				>
					<LinkTitle item={item} editable={canEdit} />
					<LinkAddress url={item.url} />
				</div>
			);
		case "drawing":
			return (
				<div
					className={`w-fit max-w-full border-rule ${cardSurface} ${cardBody}`}
				>
					<DrawingSvg
						item={item}
						width={item.w}
						height={item.h}
						className="h-auto max-w-full"
					/>
				</div>
			);
		default:
			return null;
	}
}

function CharacterSection({
	entry,
}: {
	entry: Extract<DocumentEntry, { kind: "character" }>;
}) {
	return (
		<section>
			<h3 className="flex items-center gap-2.5 text-title text-ink">
				<span
					aria-hidden
					className="size-3 shrink-0 rounded-full"
					style={{
						backgroundColor: revisionColor(entry.item.characterRef),
					}}
				/>
				<CharacterName characterRef={entry.item.characterRef} />
			</h3>
			{entry.members.length === 0 ? (
				<p className="mt-2 text-ink-2">
					Nothing belongs to this character yet.
				</p>
			) : (
				<ul className="mt-4 flex flex-col gap-4">
					{entry.members.map((member) => (
						<li key={member.id}>
							<ItemBody item={member} />
						</li>
					))}
				</ul>
			)}
		</section>
	);
}

const Entry = memo(function Entry({
	entry,
	first,
	last,
}: {
	entry: DocumentEntry;
	first: boolean;
	last: boolean;
}) {
	const { store, canEdit } = useDesk();
	const item = entry.item;
	return (
		<li
			className={`group relative flex gap-3 ${entry.kind === "character" ? "pt-6 pb-2" : ""}`}
		>
			<div className="min-w-0 flex-1">
				{entry.kind === "character" ? (
					<CharacterSection entry={entry} />
				) : (
					<ItemBody item={item} />
				)}
			</div>
			{canEdit ? (
				<div className="flex shrink-0 flex-col gap-1 opacity-0 transition-opacity duration-press group-focus-within:opacity-100 group-hover:opacity-100">
					<IconButton
						label="Move up"
						size="sm"
						icon={<ArrowUp size={16} strokeWidth={1.5} />}
						disabled={first}
						onClick={() => store.moveInDocument(item.id, "up")}
						className="disabled:invisible"
					/>
					<IconButton
						label="Move down"
						size="sm"
						icon={<ArrowDown size={16} strokeWidth={1.5} />}
						disabled={last}
						onClick={() => store.moveInDocument(item.id, "down")}
						className="disabled:invisible"
					/>
				</div>
			) : null}
		</li>
	);
});

// The same items as the board, read top to bottom in `order`, with each character's items under
// their name. Text is bound to the same Y.Text, so edits here show on the board.
export function DocumentView({
	store,
	boardId,
	canEdit,
}: {
	store: BoardStore;
	boardId: string;
	canEdit: boolean;
}) {
	const items = useBoardItems(store);
	const entries = useMemo(() => documentEntries(items), [items]);
	const context = useMemo<DeskContextValue>(
		() => ({ store, boardId, canEdit, focusId: null, clearFocus: noop }),
		[store, boardId, canEdit],
	);
	return (
		<DeskContext.Provider value={context}>
			<div className="absolute inset-0 overflow-y-auto">
				<article className="mx-auto max-w-2xl px-6 pt-10 pb-24">
					{entries.length === 0 ? (
						<EmptyState>
							This board is empty. Switch to Free to add things to it.
						</EmptyState>
					) : (
						<ul aria-label="Board items" className="flex flex-col gap-4">
							{entries.map((entry, index) => (
								<Entry
									key={entry.item.id}
									entry={entry}
									first={index === 0}
									last={index === entries.length - 1}
								/>
							))}
						</ul>
					)}
				</article>
			</div>
		</DeskContext.Provider>
	);
}
