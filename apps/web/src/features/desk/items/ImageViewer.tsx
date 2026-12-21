import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { IconButton } from "../../../components/IconButton";
import { DESCRIBED_LABEL, ReaderMark } from "../../reader/desk/marks";

export function ImageViewer({
	src,
	name,
	description,
	describedByReader,
	open,
	onOpenChange,
}: {
	src: string;
	name: string;
	description?: string;
	describedByReader: boolean;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	return (
		<Dialog.Root open={open} onOpenChange={onOpenChange}>
			<Dialog.Portal>
				<Dialog.Overlay className="fixed inset-0 z-dialog animate-fade-in bg-canvas/95" />
				<Dialog.Content
					aria-describedby={undefined}
					className="fixed inset-0 z-dialog flex flex-col items-center justify-center gap-3 p-6"
				>
					<Dialog.Title className="max-w-full truncate text-label text-ink">
						{name}
					</Dialog.Title>
					<img
						src={src}
						alt={description || name}
						className="max-h-[80vh] max-w-[92vw] rounded-card object-contain shadow-overlay"
					/>
					{description ? (
						<p className="flex max-w-prose items-start gap-2 text-body text-ink-2">
							{describedByReader ? (
								<ReaderMark
									label={DESCRIBED_LABEL}
									className="h-5 items-center"
								/>
							) : null}
							{description}
						</p>
					) : null}
					<Dialog.Close asChild>
						<IconButton
							label="Close"
							shortcut="Escape"
							icon={<X size={18} strokeWidth={1.5} />}
							className="absolute top-4 right-4"
						/>
					</Dialog.Close>
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
