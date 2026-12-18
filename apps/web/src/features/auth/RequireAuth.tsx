import { Navigate, Outlet, useLocation } from "react-router";
import { Button, ErrorText, Loading } from "../../components/ui";
import { useSession } from "./session";

export function RequireAuth() {
	const session = useSession();
	const location = useLocation();
	if (session.status === "loading") return <Loading />;
	if (session.status === "signed-out") {
		const next = encodeURIComponent(location.pathname + location.search);
		return <Navigate to={`/sign-in?next=${next}`} replace />;
	}
	if (session.status === "error") {
		return (
			<main className="mx-auto flex max-w-md flex-col gap-4 px-6 py-24">
				<ErrorText error={session.error} />
				<Button onClick={() => session.retry()}>Try again</Button>
			</main>
		);
	}
	return <Outlet />;
}
