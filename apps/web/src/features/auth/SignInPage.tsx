import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { Button } from "../../components/Button";
import { Field } from "../../components/Field";
import { errorMessage } from "../../components/ui";
import { signIn } from "../../lib/auth";
import { AuthLayout, authLink, Notice } from "./AuthLayout";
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
		<AuthLayout
			title="Sign in"
			scene="SIGN IN"
			footer={
				<>
					<p>
						New here?{" "}
						<Link to={signUpHref} className={authLink}>
							Create an account
						</Link>
					</p>
					<p className="text-small text-muted">
						Forgot your password? Ask the admin of this Scene for a reset link.
					</p>
				</>
			}
		>
			{instance.data && !instance.data.hasUsers ? (
				<div className="mb-6">
					<Notice>
						No one has an account here yet.{" "}
						<Link to="/sign-up" className={authLink}>
							Create the first account
						</Link>
						; it will be the admin.
					</Notice>
				</div>
			) : null}
			<form onSubmit={submit} className="flex flex-col gap-5">
				<Field
					label="Email"
					name="email"
					type="email"
					autoComplete="email"
					required
				/>
				<Field
					label="Password"
					name="password"
					type="password"
					autoComplete="current-password"
					required
					error={error ? <span role="alert">{errorMessage(error)}</span> : null}
				/>
				<Button
					type="submit"
					variant="primary"
					disabled={pending}
					className="mt-1"
				>
					Sign in
				</Button>
			</form>
		</AuthLayout>
	);
}
