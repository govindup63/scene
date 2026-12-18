import { Link } from "react-router";

// Shown for unknown addresses and for projects the caller cannot see, so the two look the same.
export function NotFound() {
	return (
		<div className="mx-auto max-w-md px-6 py-24">
			<h1 className="text-3xl">Not found</h1>
			<p className="mt-3 text-ink-soft">
				There is nothing at this address, or you do not have access to it.
			</p>
			<p className="mt-8">
				<Link to="/" className="text-accent underline underline-offset-2">
					Back to your projects
				</Link>
			</p>
		</div>
	);
}
