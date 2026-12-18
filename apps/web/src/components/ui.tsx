import * as Dialog from "@radix-ui/react-dialog";
import {
	type ButtonHTMLAttributes,
	type InputHTMLAttributes,
	type ReactNode,
	useId,
	useState,
} from "react";
import { isApiError } from "../lib/api";

type Variant = "primary" | "secondary" | "quiet" | "danger";

const variants: Record<Variant, string> = {
	primary: "bg-accent text-on-accent hover:opacity-90",
	secondary: "border border-rule bg-sheet text-ink hover:border-ink-soft",
	quiet: "text-ink-soft hover:text-ink hover:bg-rule/50",
	danger: "border border-danger text-danger hover:bg-danger hover:text-sheet",
};

export function Button({
	variant = "secondary",
	className = "",
	type = "button",
	...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
	return (
		<button
			type={type}
			className={`inline-flex items-center justify-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${className}`}
			{...props}
		/>
	);
}

export const inputClass =
	"w-full rounded-md border border-rule bg-sheet px-3 py-2 text-base text-ink placeholder:text-muted focus-visible:border-accent";

export function TextField({
	label,
	hint,
	className = "",
	...props
}: InputHTMLAttributes<HTMLInputElement> & {
	label: ReactNode;
	hint?: ReactNode;
}) {
	const id = useId();
	const hintId = `${id}-hint`;
	return (
		<div className={`flex flex-col gap-1.5 ${className}`}>
			<label htmlFor={id} className="text-sm font-medium text-ink-soft">
				{label}
			</label>
			<input
				id={id}
				className={inputClass}
				aria-describedby={hint ? hintId : undefined}
				{...props}
			/>
			{hint ? (
				<p id={hintId} className="text-sm text-muted">
					{hint}
				</p>
			) : null}
		</div>
	);
}

export function errorMessage(error: unknown): string {
	if (isApiError(error)) return error.message;
	if (error instanceof Error) return error.message;
	return "Something went wrong.";
}

export function ErrorText({ error }: { error: unknown }) {
	if (!error) return null;
	return (
		<p role="alert" className="text-sm text-danger">
			{errorMessage(error)}
		</p>
	);
}

export function Loading({ label = "Loading" }: { label?: string }) {
	return (
		<p role="status" className="py-16 text-center text-sm text-muted">
			{label}…
		</p>
	);
}

export function Modal({
	open,
	onOpenChange,
	title,
	description,
	children,
	wide = false,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	description?: ReactNode;
	children: ReactNode;
	wide?: boolean;
}) {
	return (
		<Dialog.Root open={open} onOpenChange={onOpenChange}>
			<Dialog.Portal>
				<Dialog.Overlay className="fixed inset-0 bg-ink/30" />
				<Dialog.Content
					{...(description ? {} : { "aria-describedby": undefined })}
					className={`fixed top-[10vh] left-1/2 max-h-[80vh] w-[calc(100%-2rem)] -translate-x-1/2 overflow-y-auto rounded-lg border border-rule bg-sheet p-6 shadow-lg ${wide ? "max-w-2xl" : "max-w-md"}`}
				>
					<Dialog.Title className="font-serif text-2xl">{title}</Dialog.Title>
					{description ? (
						<Dialog.Description className="mt-2 text-sm text-ink-soft">
							{description}
						</Dialog.Description>
					) : null}
					<div className="mt-5">{children}</div>
					<Dialog.Close asChild>
						<button
							type="button"
							aria-label="Close"
							className="absolute top-4 right-4 rounded-md px-2 py-1 text-lg leading-none text-muted hover:text-ink"
						>
							×
						</button>
					</Dialog.Close>
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
}

export function CopyField({ label, value }: { label: string; value: string }) {
	const id = useId();
	const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
	async function copy() {
		try {
			await navigator.clipboard.writeText(value);
			setStatus("copied");
		} catch {
			(document.getElementById(id) as HTMLInputElement | null)?.select();
			setStatus("failed");
		}
	}
	return (
		<div className="flex flex-col gap-1.5">
			<label htmlFor={id} className="text-sm font-medium text-ink-soft">
				{label}
			</label>
			<div className="flex gap-2">
				<input
					id={id}
					readOnly
					value={value}
					onFocus={(event) => event.currentTarget.select()}
					className={`${inputClass} font-mono text-sm`}
				/>
				<Button variant="primary" onClick={copy}>
					Copy link
				</Button>
			</div>
			<p role="status" className="min-h-5 text-sm text-muted">
				{status === "copied" ? "Copied." : null}
				{status === "failed"
					? "Copying was blocked. The link is selected; copy it yourself."
					: null}
			</p>
		</div>
	);
}

export function formatDate(value: string) {
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) return "";
	return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
		date,
	);
}
