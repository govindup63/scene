import {
	type UseMutationResult,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { NotFound } from "../../components/NotFound";
import { useToast } from "../../components/toast";
import {
	Button,
	CopyField,
	ErrorText,
	formatDate,
	Loading,
	Modal,
	TextField,
} from "../../components/ui";
import { api } from "../../lib/api";
import type {
	AdminUser,
	InstanceSettings,
	ResetLink,
	SignupMode,
} from "../../lib/api-types";
import { queryKeys } from "../../lib/query-keys";
import { useSession } from "../auth/session";

const MB = 1024 * 1024;

export function AdminPage() {
	const session = useSession();
	if (session.status !== "signed-in") return <Loading />;
	if (!session.me.isAdmin) return <NotFound />;
	return (
		<main className="mx-auto w-full max-w-4xl px-6 py-14">
			<h1 className="text-4xl">Admin</h1>
			<SettingsSection />
			<UsersSection myId={session.me.id} />
		</main>
	);
}

function SettingsSection() {
	const settings = useQuery({
		queryKey: queryKeys.adminSettings,
		queryFn: api.admin.settings,
	});
	return (
		<section className="mt-12">
			<h2 className="text-2xl">Instance</h2>
			{settings.isPending ? <Loading /> : null}
			<ErrorText error={settings.error} />
			{settings.data ? <SettingsForm initial={settings.data} /> : null}
		</section>
	);
}

const signupModes: { value: SignupMode; label: string; description: string }[] =
	[
		{
			value: "open",
			label: "Open",
			description: "Anyone who can reach this Scene can create an account.",
		},
		{
			value: "invite_only",
			label: "Invite only",
			description:
				"People need a project invitation link to create an account.",
		},
	];

function SettingsForm({ initial }: { initial: InstanceSettings }) {
	const queryClient = useQueryClient();
	const toast = useToast();
	const [signupMode, setSignupMode] = useState(initial.signupMode);
	const [megabytes, setMegabytes] = useState(
		String(Math.round((initial.maxUploadBytes / MB) * 100) / 100),
	);
	const save = useMutation({
		mutationFn: api.admin.updateSettings,
		onSuccess: (updated) => {
			queryClient.setQueryData(queryKeys.adminSettings, updated);
			queryClient.invalidateQueries({ queryKey: queryKeys.instance });
			toast("Settings saved.");
		},
	});

	const size = Number(megabytes);
	const sizeValid =
		megabytes.trim() !== "" && Number.isFinite(size) && size > 0;

	function submit(event: FormEvent) {
		event.preventDefault();
		if (sizeValid)
			save.mutate({ signupMode, maxUploadBytes: Math.round(size * MB) });
	}

	return (
		<form onSubmit={submit} className="mt-6 flex max-w-xl flex-col gap-6">
			<fieldset className="flex flex-col gap-2">
				<legend className="mb-1.5 text-sm font-medium text-ink-soft">
					Sign-up
				</legend>
				{signupModes.map((mode) => (
					<label
						key={mode.value}
						className="flex cursor-pointer items-start gap-2.5 rounded-md border border-rule bg-sheet px-3 py-2.5 has-checked:border-accent has-checked:bg-accent-soft"
					>
						<input
							type="radio"
							name="signupMode"
							value={mode.value}
							checked={signupMode === mode.value}
							onChange={() => setSignupMode(mode.value)}
							className="mt-1 accent-accent"
						/>
						<span className="flex flex-col">
							<span className="text-sm font-medium text-ink">{mode.label}</span>
							<span className="text-xs text-muted">{mode.description}</span>
						</span>
					</label>
				))}
			</fieldset>
			<TextField
				label="Maximum upload size (MB)"
				type="number"
				min="0.01"
				step="any"
				inputMode="decimal"
				value={megabytes}
				onChange={(event) => setMegabytes(event.target.value)}
				hint="Files larger than this are refused when someone drops them on a board."
				className="max-w-xs"
			/>
			<ErrorText error={save.error} />
			<div>
				<Button
					type="submit"
					variant="primary"
					disabled={!sizeValid || save.isPending}
				>
					Save settings
				</Button>
			</div>
		</form>
	);
}

function UsersSection({ myId }: { myId: string }) {
	const queryClient = useQueryClient();
	const users = useQuery({
		queryKey: queryKeys.adminUsers,
		queryFn: api.admin.users,
	});
	const [resetFor, setResetFor] = useState<AdminUser | null>(null);
	const toggle = useMutation({
		mutationFn: (user: AdminUser) =>
			api.admin.updateUser(user.id, { disabled: !user.disabled }),
		onSuccess: () =>
			queryClient.invalidateQueries({ queryKey: queryKeys.adminUsers }),
	});
	const issue = useMutation({
		mutationFn: (user: AdminUser) => api.admin.issueResetLink(user.id),
	});

	function closeReset() {
		setResetFor(null);
		issue.reset();
	}

	return (
		<section className="mt-16">
			<h2 className="text-2xl">Accounts</h2>
			{users.isPending ? <Loading /> : null}
			<ErrorText error={users.error ?? toggle.error} />
			{users.data ? (
				<div className="mt-6 overflow-x-auto">
					<table className="w-full text-left text-sm">
						<caption className="sr-only">Accounts</caption>
						<thead className="border-b border-rule text-muted">
							<tr>
								<th scope="col" className="py-2 pr-4 font-normal">
									Name
								</th>
								<th scope="col" className="py-2 pr-4 font-normal">
									Email
								</th>
								<th scope="col" className="py-2 pr-4 font-normal">
									Status
								</th>
								<th scope="col" className="py-2 pr-4 font-normal">
									Joined
								</th>
								<th scope="col" className="py-2 font-normal">
									<span className="sr-only">Actions</span>
								</th>
							</tr>
						</thead>
						<tbody className="divide-y divide-rule">
							{users.data.map((user) => (
								<tr key={user.id}>
									<td className="py-3 pr-4 text-ink">
										{user.name}
										{user.isAdmin ? (
											<span className="ml-2 text-xs text-muted">Admin</span>
										) : null}
									</td>
									<td className="py-3 pr-4 text-ink-soft">{user.email}</td>
									<td
										className={`py-3 pr-4 ${user.disabled ? "text-danger" : "text-ink-soft"}`}
									>
										{user.disabled ? "Disabled" : "Active"}
									</td>
									<td className="py-3 pr-4 text-ink-soft">
										{formatDate(user.createdAt)}
									</td>
									<td className="py-3">
										<div className="flex justify-end gap-1">
											<Button
												variant="quiet"
												aria-label={`Reset link for ${user.name}`}
												onClick={() => {
													setResetFor(user);
													issue.mutate(user);
												}}
											>
												Reset link
											</Button>
											{user.id === myId ? null : (
												<Button
													variant="quiet"
													aria-label={`${user.disabled ? "Enable" : "Disable"} ${user.name}`}
													disabled={toggle.isPending}
													onClick={() => toggle.mutate(user)}
												>
													{user.disabled ? "Enable" : "Disable"}
												</Button>
											)}
										</div>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			) : null}
			<ResetLinkDialog user={resetFor} issue={issue} onClose={closeReset} />
		</section>
	);
}

function ResetLinkDialog({
	user,
	issue,
	onClose,
}: {
	user: AdminUser | null;
	issue: UseMutationResult<ResetLink, Error, AdminUser>;
	onClose: () => void;
}) {
	return (
		<Modal
			open={user !== null}
			onOpenChange={(open) => (open ? null : onClose())}
			title={`Reset link for ${user?.name ?? ""}`}
			description={`Send this link to ${user?.email ?? ""}. It lets them set a new password once, and expires after 24 hours.`}
		>
			{issue.isPending ? <Loading label="Creating link" /> : null}
			<ErrorText error={issue.error} />
			{issue.data ? (
				<div className="flex flex-col gap-2">
					<CopyField
						label="Reset link"
						value={new URL(issue.data.url, window.location.origin).href}
					/>
					<p className="text-sm text-muted">
						Expires {new Date(issue.data.expiresAt).toLocaleString()}.
					</p>
				</div>
			) : null}
		</Modal>
	);
}
