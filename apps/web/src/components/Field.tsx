import { type ComponentPropsWithRef, type ReactNode, useId } from "react";

export type FieldProps = ComponentPropsWithRef<"input"> & {
	label: ReactNode;
	hint?: ReactNode;
	error?: ReactNode;
};

// Label above, a 32 px input, then the hint or the error.
export function Field({
	label,
	hint,
	error,
	className = "",
	...props
}: FieldProps) {
	const id = useId();
	const noteId = `${id}-note`;
	const note = error || hint;
	return (
		<div className={`flex flex-col gap-1.5 ${className}`}>
			<label htmlFor={id} className="text-label text-ink">
				{label}
			</label>
			<input
				id={id}
				className="field-control"
				aria-invalid={error ? true : undefined}
				aria-describedby={note ? noteId : undefined}
				{...props}
			/>
			{note ? (
				<p
					id={noteId}
					className={`text-small ${error ? "text-danger" : "text-muted"}`}
				>
					{note}
				</p>
			) : null}
		</div>
	);
}
