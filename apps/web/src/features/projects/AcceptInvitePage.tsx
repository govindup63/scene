import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router";
import { Button, ErrorText, Loading } from "../../components/ui";
import { api, isApiError } from "../../lib/api";
import { signOut } from "../../lib/auth";
import { queryKeys } from "../../lib/query-keys";
import { AuthLayout } from "../auth/AuthLayout";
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

	if (invitation.isPending || session.status === "loading") return <Loading />;

	if (invitation.isError) {
		return (
			<AuthLayout title="Invitation">
				{isApiError(invitation.error, "not_found") ? (
					<p className="text-ink-soft">
						This invitation link is not valid. It may have expired, been
						revoked, or already been used. Ask the person who sent it for a new
						one.
					</p>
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
		<AuthLayout title="Invitation">
			<p className="text-lg text-ink">
				You have been invited to{" "}
				<strong className="font-serif font-medium">{projectName}</strong> as{" "}
				{roleText[role]}.
			</p>
			<p className="mt-2 text-sm text-ink-soft">{roleMeaning[role]}</p>

			{me ? (
				<div className="mt-8 flex flex-col gap-4">
					{wrongAccount ? (
						<p className="rounded-md border border-danger px-4 py-3 text-sm text-ink">
							This invitation is for {email}. You are signed in with a different
							account.
						</p>
					) : null}
					<p className="text-sm text-ink-soft">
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
							variant="quiet"
							disabled={switchAccount.isPending}
							onClick={() => switchAccount.mutate()}
						>
							Use another account
						</Button>
					</div>
				</div>
			) : (
				<div className="mt-8 flex flex-col gap-4">
					{email ? (
						<p className="text-sm text-ink-soft">
							The invitation is for {email}.
						</p>
					) : null}
					<div className="flex flex-wrap items-center gap-4">
						<Link
							to={`/sign-up?invite=${encodeURIComponent(token)}&next=${next}`}
							className="rounded-md bg-accent px-3.5 py-2 text-sm font-medium text-on-accent hover:opacity-90"
						>
							Create an account
						</Link>
						<Link
							to={`/sign-in?next=${next}`}
							className="text-sm text-accent underline underline-offset-2"
						>
							Sign in
						</Link>
					</div>
				</div>
			)}
		</AuthLayout>
	);
}
