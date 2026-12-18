import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { Button, ErrorText, TextField } from "../../components/ui";
import { signIn } from "../../lib/auth";
import { AuthLayout } from "./AuthLayout";
import { safeNext, useInstance, useSession } from "./session";

export function SignInPage() {
	const [params] = useSearchParams();
	const next = safeNext(params.get("next"));
	const session = useSession();
	const instance = useInstance();
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const [error, setError] = useState<unknown>(null);
	const [pending, setPending] = useState(false);

	if (session.status === "signed-in") return <Navigate to={next} replace />;

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		setPending(true);
		setError(null);
		try {
			await signIn({
				email: String(form.get("email")),
				password: String(form.get("password")),
			});
			queryClient.clear();
			navigate(next, { replace: true });
		} catch (caught) {
			setError(caught);
			setPending(false);
		}
	}

	const signUpHref = `/sign-up${params.get("next") ? `?next=${encodeURIComponent(next)}` : ""}`;

	return (
		<AuthLayout title="Sign in">
			{instance.data && !instance.data.hasUsers ? (
				<p className="mb-6 rounded-md bg-accent-soft px-4 py-3 text-sm text-ink">
					No one has an account here yet.{" "}
					<Link to="/sign-up" className="underline">
						Create the first account
					</Link>
					; it will be the admin.
				</p>
			) : null}
			<form onSubmit={submit} className="flex flex-col gap-5">
				<TextField
					label="Email"
					name="email"
					type="email"
					autoComplete="email"
					required
				/>
				<TextField
					label="Password"
					name="password"
					type="password"
					autoComplete="current-password"
					required
				/>
				<ErrorText error={error} />
				<Button type="submit" variant="primary" disabled={pending}>
					Sign in
				</Button>
			</form>
			<p className="mt-8 text-sm text-ink-soft">
				New here?{" "}
				<Link
					to={signUpHref}
					className="text-accent underline underline-offset-2"
				>
					Create an account
				</Link>
			</p>
			<p className="mt-2 text-sm text-muted">
				Forgot your password? Ask the admin of this Scene for a reset link.
			</p>
		</AuthLayout>
	);
}
