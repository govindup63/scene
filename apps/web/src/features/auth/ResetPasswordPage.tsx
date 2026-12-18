import { useMutation, useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Link, useParams } from "react-router";
import { Button, ErrorText, Loading, TextField } from "../../components/ui";
import { api, isApiError } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import { AuthLayout } from "./AuthLayout";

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

	if (lookup.isPending) return <Loading />;

	if (lookup.isError) {
		return (
			<AuthLayout title="Reset password">
				{isApiError(lookup.error, "not_found") ? (
					<p className="text-ink-soft">
						This reset link is not valid. It may have expired or already been
						used. Ask the admin of this Scene for a new one.
					</p>
				) : (
					<ErrorText error={lookup.error} />
				)}
			</AuthLayout>
		);
	}

	if (complete.isSuccess) {
		return (
			<AuthLayout title="Reset password">
				<p className="text-ink-soft">Your password has been changed.</p>
				<p className="mt-8">
					<Link
						to="/sign-in"
						className="text-accent underline underline-offset-2"
					>
						Sign in with your new password
					</Link>
				</p>
			</AuthLayout>
		);
	}

	function submit(event: FormEvent) {
		event.preventDefault();
		complete.mutate(password);
	}

	return (
		<AuthLayout title="Reset password">
			<p className="mb-6 text-ink-soft">
				Choose a new password for{" "}
				<strong className="font-medium text-ink">{lookup.data.email}</strong>.
			</p>
			<form onSubmit={submit} className="flex flex-col gap-5">
				<TextField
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
				<Button type="submit" variant="primary" disabled={complete.isPending}>
					Set password
				</Button>
			</form>
		</AuthLayout>
	);
}
