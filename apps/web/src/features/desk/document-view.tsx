import { memo, useMemo } from "react";
import { api } from "../../lib/api";
import { CharacterName } from "../characters/frame";
import { type DocumentEntry, documentEntries } from "../characters/sections";
import { DeskContext, type DeskContextValue, useDesk } from "./context";
import { AttachmentLink } from "./items/AttachmentNode";
import { BoundTextarea } from "./items/BoundTextarea";
import { DrawingSvg } from "./items/DrawingNode";
import { LinkAddress, LinkTitle } from "./items/LinkNode";
import { type BoardStore, type DeskItem, useBoardItems } from "./store";

const noop = () => {};

function ItemBody({ item }: { item: DeskItem }) {
	const { store, canEdit } = useDesk();
	switch (item.type) {
		case "text":
			return (
				<BoundTextarea
					text={item.text}
					label="Note"
					readOnly={!canEdit}
					onChange={(value) => store.setText(item.id, value)}
					className="font-serif text-lg leading-relaxed"
				/>
			);
		case "image":
			return (
				<a href={api.files.url(item.fileId)} target="_blank" rel="noreferrer">
					<img
						src={api.files.url(item.fileId)}
						alt={item.fileName}
						loading="lazy"
						className="max-h-[70vh] max-w-full rounded border border-rule"
					/>
				</a>
			);
		case "audio":
			return (
				<figure className="flex flex-col gap-2">
					<figcaption className="text-sm font-medium">
						{item.fileName}
					</figcaption>
					{/* biome-ignore lint/a11y/useMediaCaption: writers' own voice memos have no captions */}
					<audio
						controls
						preload="metadata"
						src={api.files.url(item.fileId)}
						className="w-full"
					/>
				</figure>
			);
		case "attachment":
			return <AttachmentLink fileId={item.fileId} fileName={item.fileName} />;
		case "link":
			return (
				<div className="flex flex-col gap-1">
					<LinkTitle item={item} editable={canEdit} />
					<LinkAddress url={item.url} />
				</div>
			);
		case "drawing":
			return (
				<DrawingSvg
					item={item}
					width={item.w}
					height={item.h}
					className="h-auto max-w-full"
				/>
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
			<h3 className="font-serif text-2xl">
				<CharacterName characterRef={entry.item.characterRef} />
			</h3>
			{entry.members.length === 0 ? (
				<p className="mt-2 text-sm text-muted">
					Nothing belongs to this character yet.
				</p>
			) : (
				<ul className="mt-2 divide-y divide-rule border-l-2 border-rule pl-4">
					{entry.members.map((member) => (
						<li key={member.id} className="py-3">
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
		<li className="group relative flex gap-3 py-4">
			<div className="min-w-0 flex-1">
				{entry.kind === "character" ? (
					<CharacterSection entry={entry} />
				) : (
					<ItemBody item={item} />
				)}
			</div>
			{canEdit ? (
				<div className="flex shrink-0 flex-col gap-1 opacity-40 group-focus-within:opacity-100 group-hover:opacity-100">
					<button
						type="button"
						aria-label="Move up"
						disabled={first}
						onClick={() => store.moveInDocument(item.id, "up")}
						className="rounded px-2 py-0.5 text-muted hover:bg-rule/50 hover:text-ink disabled:invisible"
					>
						↑
					</button>
					<button
						type="button"
						aria-label="Move down"
						disabled={last}
						onClick={() => store.moveInDocument(item.id, "down")}
						className="rounded px-2 py-0.5 text-muted hover:bg-rule/50 hover:text-ink disabled:invisible"
					>
						↓
					</button>
				</div>
			) : null}
		</li>
	);
});

// The same items as the board, read top to bottom in `order`, with each character's items under
// their name. Text is bound to the same Y.Text, so edits here show on the board.
export function DocumentView({
	store,
	canEdit,
}: {
	store: BoardStore;
	canEdit: boolean;
}) {
	const items = useBoardItems(store);
	const entries = useMemo(() => documentEntries(items), [items]);
	const context = useMemo<DeskContextValue>(
		() => ({ store, canEdit, focusId: null, clearFocus: noop }),
		[store, canEdit],
	);
	return (
		<DeskContext.Provider value={context}>
			<div className="absolute inset-0 overflow-y-auto">
				<article className="mx-auto max-w-2xl px-6 py-10">
					{entries.length === 0 ? (
						<p className="py-16 text-center text-muted">
							This board is empty. Switch to Free to add things to it.
						</p>
					) : (
						<ul aria-label="Board items" className="divide-y divide-rule">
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
