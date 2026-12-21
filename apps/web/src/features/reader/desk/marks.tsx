import { Glasses } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import { useDesk } from "../../desk/context";
import type { FileDeskItem, TextSource } from "../../desk/store";

export const SOURCE_LABEL: Record<TextSource, string> = {
	transcript: "Transcribed by the Reader",
	interview: "Kept from an interview",
	coverage: "Coverage by the Reader",
};

export const DESCRIBED_LABEL = "Described by the Reader";

// The small glasses that mark what the Reader made on the Desk. It is the only mark: the text
// beside it is the writer's to edit, in ink.
export function ReaderMark({
	label,
	className = "",
}: {
	label: string;
	className?: string;
}) {
	return (
		<span
			role="img"
			aria-label={label}
			title={label}
			className={`flex shrink-0 text-pencil ${className}`}
		>
			<Glasses aria-hidden size={14} strokeWidth={1.5} />
		</span>
	);
}

// The glasses in a sourced card's top right corner, clear of its tag rule.
export function CardMark({ source }: { source: TextSource | undefined }) {
	if (!source) return null;
	return (
		<ReaderMark
			label={SOURCE_LABEL[source]}
			className="absolute top-2 right-2"
		/>
	);
}

// An image's description under it in document view, editable in place. Once the writer edits
// it, it is theirs: the glasses go, and the Reader reads their words from then on.
export function ImageDescription({ item }: { item: FileDeskItem }) {
	const { store, canEdit } = useDesk();
	const field = useRef<HTMLTextAreaElement>(null);
	const value = item.description ?? "";
	// biome-ignore lint/correctness/useExhaustiveDependencies: measures again as the text changes
	useLayoutEffect(() => {
		const element = field.current;
		if (!element) return;
		element.style.height = "auto";
		element.style.height = `${element.scrollHeight}px`;
	}, [value]);
	if (item.description === undefined) return null;
	return (
		<div className="mt-2 flex items-start gap-2">
			{item.describedBy === "reader" ? (
				<ReaderMark label={DESCRIBED_LABEL} className="h-5 items-center" />
			) : null}
			<textarea
				ref={field}
				aria-label="Description"
				value={value}
				readOnly={!canEdit}
				rows={1}
				spellCheck
				onChange={(event) => store.setDescription(item.id, event.target.value)}
				className="block w-full resize-none overflow-hidden rounded-control bg-transparent text-body text-ink-2 outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
			/>
		</div>
	);
}
