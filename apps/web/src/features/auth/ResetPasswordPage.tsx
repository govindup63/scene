import { useMutation, useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Link, useParams } from "react-router";
import { Button, buttonClass } from "../../components/Button";
import { Field } from "../../components/Field";
import { ErrorText } from "../../components/ui";
import { api, isApiError } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import { AuthLayout, AuthLoading, authLink, Notice } from "./AuthLayout";

export function ResetPasswordPage() {
	const token = useParams().token ?? "";
	const lookup = useQuery({
		queryKey: queryKeys.passwordReset(token),
		queryFn: () => api.passwordReset.lookup(token),
	});
	const [password, setPassword] = useState("");
	const complete = useMutation({
		mutationFn: (newPassword: string) =>
			api.passwordReset.complete(token, newPassword),
	});

	if (lookup.isPending) return <AuthLoading />;

	if (lookup.isError) {
		return (
			<AuthLayout
				title="Reset password"
				scene="NEW PASSWORD"
				footer={
					<Link to="/sign-in" className={authLink}>
						Back to sign in
					</Link>
				}
			>
				{isApiError(lookup.error, "not_found") ? (
					<Notice>
						This reset link is not valid. It may have expired or already been
						used. Ask the admin of this Scene for a new one.
					</Notice>
				) : (
					<ErrorText error={lookup.error} />
				)}
			</AuthLayout>
		);
	}

	if (complete.isSuccess) {
		return (
			<AuthLayout title="Reset password" scene="NEW PASSWORD">
				<p className="text-ink-2">Your password has been changed.</p>
				<Link
					to="/sign-in"
					className={`${buttonClass({ variant: "primary" })} mt-6 w-full`}
				>
					Sign in with your new password
				</Link>
			</AuthLayout>
		);
	}

	function submit(event: FormEvent) {
		event.preventDefault();
		complete.mutate(password);
	}

	return (
		<AuthLayout title="Reset password" scene="NEW PASSWORD">
			<p className="mb-6 text-ink-2">
				Choose a new password for{" "}
				<strong className="font-medium text-ink">{lookup.data.email}</strong>.
			</p>
			<form onSubmit={submit} className="flex flex-col gap-5">
				<Field
					label="New password"
					type="password"
					autoComplete="new-password"
					required
					minLength={8}
					hint="At least 8 characters."
					value={password}
					onChange={(event) => setPassword(event.target.value)}
				/>
				<ErrorText error={complete.error} />
				<Button
					type="submit"
					variant="primary"
					disabled={complete.isPending}
					className="mt-1"
				>
					Set password
				</Button>
			</form>
		</AuthLayout>
	);
}
