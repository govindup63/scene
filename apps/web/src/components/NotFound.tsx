import { Link } from "react-router";
import { buttonClass } from "./Button";
import { EmptyState } from "./EmptyState";

// Shown for unknown addresses and for projects the caller cannot see, so the two look the same.
export function NotFound() {
	return (
		<div className="mx-auto flex w-full max-w-md flex-col items-center pt-24">
			<h1 className="text-title">Not found</h1>
			<EmptyState
				className="pt-2"
				action={
					<Link to="/" className={buttonClass({ variant: "secondary" })}>
						Back to projects
					</Link>
				}
			>
				There is nothing at this address, or you do not have access to it.
			</EmptyState>
		</div>
	);
}
