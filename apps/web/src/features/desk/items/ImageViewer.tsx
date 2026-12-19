import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { IconButton } from "../../../components/IconButton";

export function ImageViewer({
	src,
	name,
	open,
	onOpenChange,
}: {
	src: string;
	name: string;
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
						alt={name}
						className="max-h-[85vh] max-w-[92vw] rounded-card object-contain shadow-overlay"
					/>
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
