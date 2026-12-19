import { Navigate, Outlet, useLocation } from "react-router";
import { Button } from "../../components/Button";
import { Busy, ErrorText } from "../../components/ui";
import { useSession } from "./session";

export function RequireAuth() {
	const session = useSession();
	const location = useLocation();
	// The bar's outline, so the frame does not jump when the session arrives.
	if (session.status === "loading")
		return (
			<Busy label="Loading">
				<div className="h-12 border-b border-rule bg-surface" />
			</Busy>
		);
	if (session.status === "signed-out") {
		const next = encodeURIComponent(location.pathname + location.search);
		return <Navigate to={`/sign-in?next=${next}`} replace />;
	}
	if (session.status === "error") {
		return (
			<main className="mx-auto flex max-w-md flex-col items-center gap-4 px-6 py-24 text-center">
				<ErrorText error={session.error} />
				<Button onClick={() => session.retry()}>Try again</Button>
			</main>
		);
	}
	return <Outlet />;
}
