import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { Button } from "../../components/Button";
import { Field } from "../../components/Field";
import { ErrorText } from "../../components/ui";
import { signUp } from "../../lib/auth";
import { AuthLayout, AuthLoading, authLink, Notice } from "./AuthLayout";
import { safeNext, useInstance, useSession } from "./session";

export function SignUpPage() {
	const [params] = useSearchParams();
	const next = safeNext(params.get("next"));
	const inviteToken = params.get("invite");
	const session = useSession();
	const instance = useInstance();
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const [error, setError] = useState<unknown>(null);
	const [pending, setPending] = useState(false);

	if (session.status === "signed-in") return <Navigate to={next} replace />;
	if (instance.isPending) return <AuthLoading />;

	const signInHref = `/sign-in${params.get("next") ? `?next=${encodeURIComponent(next)}` : ""}`;

	if (instance.data?.signupMode === "invite_only" && !inviteToken) {
		return (
			<AuthLayout title="Create an account" scene="NEW ACCOUNT">
				<Notice>
					This Scene is invite only. Ask someone who already uses it to send you
					an invitation link, then open that link to create your account.
				</Notice>
				<p className="mt-6">
					<Link to={signInHref} className={authLink}>
						Sign in instead
					</Link>
				</p>
			</AuthLayout>
		);
	}

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		setPending(true);
		setError(null);
		try {
			await signUp({
				name: String(form.get("name")).trim(),
				email: String(form.get("email")),
				password: String(form.get("password")),
				inviteToken,
			});
			queryClient.clear();
			navigate(next, { replace: true });
		} catch (caught) {
			setError(caught);
			setPending(false);
		}
	}

	return (
		<AuthLayout
			title="Create an account"
			scene="NEW ACCOUNT"
			footer={
				<p>
					Already have an account?{" "}
					<Link to={signInHref} className={authLink}>
						Sign in
					</Link>
				</p>
			}
		>
			{instance.data && !instance.data.hasUsers ? (
				<div className="mb-6">
					<Notice>
						This is the first account on this Scene, so it will be the admin
						account.
					</Notice>
				</div>
			) : null}
			<ErrorText error={instance.error} />
			<form onSubmit={submit} className="flex flex-col gap-5">
				<Field
					label="Name"
					name="name"
					autoComplete="name"
					required
					maxLength={100}
				/>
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
					autoComplete="new-password"
					required
					minLength={8}
					hint="At least 8 characters."
				/>
				<ErrorText error={error} />
				<Button
					type="submit"
					variant="primary"
					disabled={pending}
					className="mt-1"
				>
					Create account
				</Button>
			</form>
		</AuthLayout>
	);
}
