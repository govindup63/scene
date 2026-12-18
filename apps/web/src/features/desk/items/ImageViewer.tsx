import * as Dialog from "@radix-ui/react-dialog";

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
				<Dialog.Overlay className="fixed inset-0 z-50 bg-black/85" />
				<Dialog.Content
					aria-describedby={undefined}
					className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 p-6"
				>
					<Dialog.Title className="max-w-full truncate text-sm text-white">
						{name}
					</Dialog.Title>
					<img
						src={src}
						alt={name}
						className="max-h-[85vh] max-w-[92vw] rounded object-contain shadow-lg"
					/>
					<Dialog.Close asChild>
						<button
							type="button"
							aria-label="Close"
							className="absolute top-4 right-4 rounded-md px-3 py-1 text-2xl leading-none text-white hover:bg-white/10"
						>
							×
						</button>
					</Dialog.Close>
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
}
