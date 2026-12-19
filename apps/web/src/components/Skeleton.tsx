// A still block in the shape of what is loading. The region around it says what is loading.
export function Skeleton({ className = "" }: { className?: string }) {
	return (
		<div
			aria-hidden="true"
			className={`rounded-control bg-ink/8 ${className}`}
		/>
	);
}
