import { ROLES, type Role } from "@scene/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useNavigate } from "react-router";
import { useToast } from "../../components/toast";
import {
	Button,
	ErrorText,
	formatDate,
	inputClass,
	Loading,
	Modal,
} from "../../components/ui";
import { api } from "../../lib/api";
import type { Invitation, Member } from "../../lib/api-types";
import { queryKeys } from "../../lib/query-keys";
import { InviteDialog } from "./InviteDialog";
import { useProject } from "./ProjectContext";

export function MembersPanel({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { project, can } = useProject();
	const [inviting, setInviting] = useState(false);
	const isOwner = can("manage-members");

	return (
		<Modal open={open} onOpenChange={onOpenChange} title="Members" wide>
			{open ? (
				<div className="flex flex-col gap-8">
					<MemberList />
					{isOwner ? (
						<>
							<div>
								<Button variant="primary" onClick={() => setInviting(true)}>
									Invite people
								</Button>
							</div>
							<PendingInvitations projectId={project.id} />
							<InviteDialog open={inviting} onOpenChange={setInviting} />
						</>
					) : null}
				</div>
			) : null}
		</Modal>
	);
}

function MemberList() {
	const { project, userId, can } = useProject();
	const members = useQuery({
		queryKey: queryKeys.members(project.id),
		queryFn: () => api.members.list(project.id),
	});
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const toast = useToast();
	const [confirming, setConfirming] = useState<string | null>(null);

	const changeRole = useMutation({
		mutationFn: ({ member, role }: { member: Member; role: Role }) =>
			api.members.update(project.id, member.userId, role),
		onSuccess: (_member, { member }) => {
			queryClient.invalidateQueries({
				queryKey: queryKeys.members(project.id),
			});
			if (member.userId === userId)
				queryClient.invalidateQueries({
					queryKey: queryKeys.project(project.id),
				});
		},
	});
	const remove = useMutation({
		mutationFn: (member: Member) =>
			api.members.remove(project.id, member.userId),
		onSuccess: (_result, member) => {
			setConfirming(null);
			if (member.userId === userId) {
				queryClient.removeQueries({ queryKey: queryKeys.project(project.id) });
				queryClient.invalidateQueries({ queryKey: queryKeys.projects });
				toast(`You left ${project.name}.`);
				navigate("/", { replace: true });
				return;
			}
			queryClient.invalidateQueries({
				queryKey: queryKeys.members(project.id),
			});
		},
	});

	if (members.isPending) return <Loading />;
	if (members.isError) return <ErrorText error={members.error} />;

	const isOwner = can("manage-members");

	return (
		<div className="flex flex-col gap-3">
			<ul className="divide-y divide-rule border-y border-rule">
				{members.data.map((member) => {
					const isMe = member.userId === userId;
					const label = `${member.name}${isMe ? " (you)" : ""}`;
					return (
						<li
							key={member.userId}
							className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3"
						>
							<div className="flex min-w-0 flex-1 flex-col">
								<span className="text-ink">{label}</span>
								<span className="truncate text-sm text-muted">
									{member.email}
								</span>
							</div>
							{isOwner ? (
								<RoleSelect
									label={`Role for ${label}`}
									value={member.role}
									disabled={changeRole.isPending}
									onChange={(role) => changeRole.mutate({ member, role })}
								/>
							) : (
								<span className="text-sm text-ink-soft capitalize">
									{member.role}
								</span>
							)}
							{confirming === member.userId ? (
								<span className="flex items-center gap-2">
									<Button
										variant="danger"
										onClick={() => remove.mutate(member)}
										disabled={remove.isPending}
									>
										{isMe ? "Leave" : "Remove"}
									</Button>
									<Button variant="quiet" onClick={() => setConfirming(null)}>
										Cancel
									</Button>
								</span>
							) : isMe ? (
								<Button
									variant="quiet"
									onClick={() => setConfirming(member.userId)}
								>
									Leave project
								</Button>
							) : isOwner ? (
								<Button
									variant="quiet"
									aria-label={`Remove ${member.name}`}
									onClick={() => setConfirming(member.userId)}
								>
									Remove
								</Button>
							) : null}
						</li>
					);
				})}
			</ul>
			<ErrorText error={changeRole.error ?? remove.error} />
		</div>
	);
}

function RoleSelect({
	label,
	value,
	onChange,
	disabled,
}: {
	label: string;
	value: Role;
	onChange: (role: Role) => void;
	disabled?: boolean;
}) {
	const id = useId();
	return (
		<>
			<label htmlFor={id} className="sr-only">
				{label}
			</label>
			<select
				id={id}
				value={value}
				disabled={disabled}
				onChange={(event) => onChange(event.target.value as Role)}
				className={`${inputClass} w-auto py-1.5 text-sm capitalize`}
			>
				{[...ROLES].reverse().map((role) => (
					<option key={role} value={role}>
						{role}
					</option>
				))}
			</select>
		</>
	);
}

function PendingInvitations({ projectId }: { projectId: string }) {
	const headingId = useId();
	const queryClient = useQueryClient();
	const invitations = useQuery({
		queryKey: queryKeys.invitations(projectId),
		queryFn: () => api.invitations.list(projectId),
	});
	const revoke = useMutation({
		mutationFn: (invitation: Invitation) =>
			api.invitations.revoke(projectId, invitation.id),
		onSuccess: () =>
			queryClient.invalidateQueries({
				queryKey: queryKeys.invitations(projectId),
			}),
	});

	return (
		<section aria-labelledby={headingId} className="flex flex-col gap-3">
			<h3 id={headingId} className="text-lg">
				Pending invitations
			</h3>
			{invitations.isPending ? <Loading /> : null}
			<ErrorText error={invitations.error ?? revoke.error} />
			{invitations.data?.length === 0 ? (
				<p className="text-sm text-muted">No pending invitations.</p>
			) : null}
			{invitations.data?.length ? (
				<ul className="divide-y divide-rule border-y border-rule">
					{invitations.data.map((invitation) => (
						<li
							key={invitation.id}
							className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3"
						>
							<div className="flex min-w-0 flex-1 flex-col">
								<span className="truncate text-ink">
									{invitation.email ?? "Anyone with the link"}
								</span>
								<span className="text-sm text-muted">
									<span className="capitalize">{invitation.role}</span>, expires{" "}
									{formatDate(invitation.expiresAt)}
								</span>
							</div>
							<Button
								variant="quiet"
								aria-label={`Revoke invitation for ${invitation.email ?? `link (${invitation.role})`}`}
								disabled={revoke.isPending}
								onClick={() => revoke.mutate(invitation)}
							>
								Revoke
							</Button>
						</li>
					))}
				</ul>
			) : null}
		</section>
	);
}
