import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router";
import { Button, buttonClass } from "../../components/Button";
import { ErrorText } from "../../components/ui";
import { api, isApiError } from "../../lib/api";
import { signOut } from "../../lib/auth";
import { queryKeys } from "../../lib/query-keys";
import { AuthLayout, AuthLoading, authLink, Notice } from "../auth/AuthLayout";
import { useSession } from "../auth/session";

const roleText = { editor: "an editor", viewer: "a viewer" } as const;
const roleMeaning = {
	editor: "You will be able to write the script and work on the Desk.",
	viewer: "You will be able to read everything, but not change anything.",
} as const;

export function AcceptInvitePage() {
	const token = useParams().token ?? "";
	const session = useSession();
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const invitation = useQuery({
		queryKey: queryKeys.invitation(token),
		queryFn: () => api.invitations.lookup(token),
	});
	const accept = useMutation({
		mutationFn: () => api.invitations.accept(token),
		onSuccess: ({ projectId }) => {
			queryClient.invalidateQueries({ queryKey: queryKeys.projects });
			navigate(`/p/${projectId}/script`, { replace: true });
		},
	});
	const switchAccount = useMutation({
		mutationFn: signOut,
		onSuccess: () => {
			queryClient.clear();
			navigate(`/sign-in?next=${encodeURIComponent(`/invite/${token}`)}`, {
				replace: true,
			});
		},
	});

	if (invitation.isPending || session.status === "loading")
		return <AuthLoading />;

	if (invitation.isError) {
		return (
			<AuthLayout
				title="Invitation"
				scene="INVITATION"
				footer={
					<Link to="/" className={authLink}>
						Go to Scene
					</Link>
				}
			>
				{isApiError(invitation.error, "not_found") ? (
					<Notice>
						This invitation link is not valid. It may have expired, been
						revoked, or already been used. Ask the person who sent it for a new
						one.
					</Notice>
				) : (
					<ErrorText error={invitation.error} />
				)}
			</AuthLayout>
		);
	}

	const { projectName, role, email } = invitation.data;
	const next = encodeURIComponent(`/invite/${token}`);
	const me = session.status === "signed-in" ? session.me : null;
	const wrongAccount =
		me !== null &&
		email !== null &&
		email.toLowerCase() !== me.email.toLowerCase();

	return (
		<AuthLayout title="Invitation" scene="INVITATION">
			<p className="text-ink-2">
				You have been invited to{" "}
				<strong className="mt-1 block text-title text-ink">
					{projectName}
				</strong>
			</p>
			<p className="mt-1 text-ink-2">
				as {roleText[role]}. {roleMeaning[role]}
			</p>

			{me ? (
				<div className="mt-8 flex flex-col gap-4 border-t border-rule pt-6">
					{wrongAccount ? (
						<Notice tone="warning">
							This invitation is for {email}. You are signed in with a different
							account.
						</Notice>
					) : null}
					<p className="text-ink-2">
						You will join as{" "}
						<strong className="font-medium text-ink">{me.name}</strong> (
						{me.email}).
					</p>
					<ErrorText error={accept.error ?? switchAccount.error} />
					<div className="flex flex-wrap gap-2">
						<Button
							variant="primary"
							disabled={wrongAccount || accept.isPending}
							onClick={() => accept.mutate()}
						>
							Accept invitation
						</Button>
						<Button
							variant="ghost"
							disabled={switchAccount.isPending}
							onClick={() => switchAccount.mutate()}
						>
							Use another account
						</Button>
					</div>
				</div>
			) : (
				<div className="mt-8 flex flex-col gap-4 border-t border-rule pt-6">
					{email ? (
						<p className="text-ink-2">The invitation is for {email}.</p>
					) : null}
					<div className="flex flex-wrap items-center gap-4">
						<Link
							to={`/sign-up?invite=${encodeURIComponent(token)}&next=${next}`}
							className={buttonClass({ variant: "primary" })}
						>
							Create an account
						</Link>
						<Link to={`/sign-in?next=${next}`} className={authLink}>
							Sign in
						</Link>
					</div>
				</div>
			)}
		</AuthLayout>
	);
}
