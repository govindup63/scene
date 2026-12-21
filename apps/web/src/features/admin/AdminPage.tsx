import {
	type UseMutationResult,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { KeyRound, UserCheck, UserX } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { EmptyState } from "../../components/EmptyState";
import { Field } from "../../components/Field";
import { IconButton } from "../../components/IconButton";
import { NotFound } from "../../components/NotFound";
import { Skeleton } from "../../components/Skeleton";
import { useToast } from "../../components/toast";
import { Busy, CopyField, ErrorText, formatDate } from "../../components/ui";
import { api } from "../../lib/api";
import type {
	AdminUser,
	InstanceSettings,
	ResetLink,
	SignupMode,
} from "../../lib/api-types";
import { queryKeys } from "../../lib/query-keys";
import { useSession } from "../auth/session";
import { ReaderSettings } from "./ReaderSettings";

const MB = 1024 * 1024;

const CELL = "py-2 pr-6";

export function AdminPage() {
	const session = useSession();
	if (session.status !== "signed-in") return null;
	if (!session.me.isAdmin) return <NotFound />;
	return (
		<main className="mx-auto w-full max-w-4xl px-8 pt-16 pb-24">
			<h1 className="text-display">Admin</h1>
			<p className="mt-2 text-ink-2">
				Settings for everyone on this Scene, and the accounts on it.
			</p>
			<SettingsSection />
			<ReaderSettings />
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
		<section className="mt-12 border-t border-rule pt-8">
			<h2 className="text-title">Instance</h2>
			{settings.isPending ? (
				<Busy
					label="Loading settings"
					className="mt-6 flex max-w-xl flex-col gap-2"
				>
					<Skeleton className="h-4 w-16" />
					<Skeleton className="h-14" />
					<Skeleton className="h-14" />
				</Busy>
			) : null}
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
			toast("Settings saved.", "success");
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
				<legend className="mb-1.5 text-label text-ink">Sign-up</legend>
				{signupModes.map((mode) => (
					<label key={mode.value} className="choice-card">
						<input
							type="radio"
							name="signupMode"
							value={mode.value}
							checked={signupMode === mode.value}
							onChange={() => setSignupMode(mode.value)}
						/>
						<span className="flex flex-col">
							<span className="text-label text-ink">{mode.label}</span>
							<span className="text-small text-muted">{mode.description}</span>
						</span>
					</label>
				))}
			</fieldset>
			<Field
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
		<section className="mt-16 border-t border-rule pt-8">
			<h2 className="text-title">Accounts</h2>
			<ErrorText error={users.error ?? toggle.error} />
			<div className="mt-6 overflow-x-auto">
				<table className="w-full text-left tabular-nums">
					<caption className="sr-only">Accounts</caption>
					<thead className="border-b border-rule text-small text-muted">
						<tr>
							<th scope="col" className={`${CELL} font-normal`}>
								Name
							</th>
							<th scope="col" className={`${CELL} font-normal`}>
								Email
							</th>
							<th scope="col" className={`${CELL} font-normal`}>
								Role
							</th>
							<th scope="col" className={`${CELL} font-normal`}>
								Status
							</th>
							<th scope="col" className={`${CELL} font-normal`}>
								Created
							</th>
							<th scope="col" className="py-2 font-normal">
								<span className="sr-only">Actions</span>
							</th>
						</tr>
					</thead>
					<tbody className="divide-y divide-rule">
						{users.data?.map((user) => (
							<tr key={user.id} className="h-12">
								<td className={`${CELL} text-strong text-ink`}>{user.name}</td>
								<td className={`${CELL} text-ink-2`}>{user.email}</td>
								<td className={`${CELL} text-ink-2`}>
									{user.isAdmin ? "Admin" : "Member"}
								</td>
								<td className={CELL}>
									<span
										className={`inline-flex items-center gap-1.5 ${user.disabled ? "text-danger" : "text-ink-2"}`}
									>
										<span
											aria-hidden
											className={`size-1.5 rounded-full ${user.disabled ? "bg-danger" : "bg-ok"}`}
										/>
										{user.disabled ? "Disabled" : "Active"}
									</span>
								</td>
								<td className={`${CELL} text-ink-2`}>
									{formatDate(user.createdAt)}
								</td>
								<td className="py-2">
									<div className="flex justify-end gap-0.5">
										<IconButton
											label={`Reset link for ${user.name}`}
											icon={<KeyRound size={16} strokeWidth={1.5} />}
											onClick={() => {
												setResetFor(user);
												issue.mutate(user);
											}}
										/>
										{user.id === myId ? null : (
											<IconButton
												label={`${user.disabled ? "Enable" : "Disable"} ${user.name}`}
												icon={
													user.disabled ? (
														<UserCheck size={16} strokeWidth={1.5} />
													) : (
														<UserX size={16} strokeWidth={1.5} />
													)
												}
												disabled={toggle.isPending}
												onClick={() => toggle.mutate(user)}
											/>
										)}
									</div>
								</td>
							</tr>
						))}
					</tbody>
				</table>
				{users.isPending ? (
					<Busy label="Loading accounts" className="divide-y divide-rule">
						{["w-24", "w-32", "w-20"].map((width) => (
							<div key={width} className="flex h-12 items-center gap-8">
								<Skeleton className={`h-4 ${width}`} />
								<Skeleton className="h-4 w-40" />
								<Skeleton className="h-4 w-14" />
								<Skeleton className="h-4 w-14" />
								<Skeleton className="h-4 w-20" />
							</div>
						))}
					</Busy>
				) : null}
				{users.data?.length === 0 ? (
					<EmptyState>
						No accounts yet. People appear here once they sign up.
					</EmptyState>
				) : null}
			</div>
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
		<Dialog
			open={user !== null}
			onOpenChange={(open) => (open ? null : onClose())}
			title={`Reset link for ${user?.name ?? ""}`}
			description={`Send this link to ${user?.email ?? ""}. It lets them set a new password once, and expires after 24 hours.`}
		>
			{issue.isPending ? (
				<Busy label="Creating link" className="flex flex-col gap-1.5">
					<Skeleton className="h-4 w-20" />
					<Skeleton className="h-8" />
				</Busy>
			) : null}
			<ErrorText error={issue.error} />
			{issue.data ? (
				<div className="flex flex-col gap-2">
					<CopyField
						label="Reset link"
						value={new URL(issue.data.url, window.location.origin).href}
					/>
					<p className="text-small text-muted">
						Expires {new Date(issue.data.expiresAt).toLocaleString()}.
					</p>
				</div>
			) : null}
		</Dialog>
	);
}
