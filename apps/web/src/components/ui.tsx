import { Check, Copy } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { isApiError } from "../lib/api";
import { Button } from "./Button";
import { useToast } from "./toast";

export function errorMessage(error: unknown): string {
	if (isApiError(error)) return error.message;
	if (error instanceof Error) return error.message;
	return "Something went wrong.";
}

export function ErrorText({ error }: { error: unknown }) {
	if (!error) return null;
	return (
		<p role="alert" className="text-small text-danger">
			{errorMessage(error)}
		</p>
	);
}

// Still skeleton blocks stand for what is loading; this names them for screen readers.
export function Busy({
	label,
	className = "",
	children,
}: {
	label: string;
	className?: string;
	children?: ReactNode;
}) {
	return (
		<div role="status" aria-label={label} className={className}>
			{children}
		</div>
	);
}

export function CopyField({ label, value }: { label: string; value: string }) {
	const id = useId();
	const toast = useToast();
	const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
	async function copy() {
		try {
			await navigator.clipboard.writeText(value);
			setStatus("copied");
			toast(`${label} copied.`, "success");
		} catch {
			(document.getElementById(id) as HTMLInputElement | null)?.select();
			setStatus("failed");
		}
	}
	return (
		<div className="flex flex-col gap-1.5">
			<label htmlFor={id} className="text-label text-ink">
				{label}
			</label>
			<div className="flex gap-2">
				<input
					id={id}
					readOnly
					value={value}
					onFocus={(event) => event.currentTarget.select()}
					className="field-control text-small"
				/>
				<Button
					variant="primary"
					icon={
						status === "copied" ? (
							<Check size={16} strokeWidth={1.5} />
						) : (
							<Copy size={16} strokeWidth={1.5} />
						)
					}
					onClick={copy}
				>
					Copy link
				</Button>
			</div>
			{status === "failed" ? (
				<p role="alert" className="text-small text-danger">
					Copying was blocked. The link is selected; copy it yourself.
				</p>
			) : null}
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
