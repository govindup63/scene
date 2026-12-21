import { ROLES, type Role } from "@scene/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, UserMinus, UserPlus } from "lucide-react";
import { useId, useState } from "react";
import { useNavigate } from "react-router";
import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { IconButton } from "../../components/IconButton";
import {
	Menu,
	MenuContent,
	MenuRadioGroup,
	MenuRadioItem,
	MenuTrigger,
} from "../../components/Menu";
import { Skeleton } from "../../components/Skeleton";
import { useToast } from "../../components/toast";
import { Busy, ErrorText, formatDate } from "../../components/ui";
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
		<Dialog
			open={open}
			onOpenChange={onOpenChange}
			title="Members"
			description={`People who can open ${project.name}.`}
			size="lg"
		>
			{open ? (
				<div className="flex flex-col gap-6">
					<div className="flex flex-col gap-1">
						<div className="flex h-8 items-center justify-between gap-4">
							<h3 className="text-label text-ink-2">People</h3>
							{isOwner ? (
								<Button
									variant="primary"
									size="sm"
									icon={<UserPlus size={16} strokeWidth={1.5} />}
									onClick={() => setInviting(true)}
								>
									Invite people
								</Button>
							) : null}
						</div>
						<MemberList />
					</div>
					{isOwner ? (
						<>
							<PendingInvitations projectId={project.id} />
							<InviteDialog open={inviting} onOpenChange={setInviting} />
						</>
					) : null}
				</div>
			) : null}
		</Dialog>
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
				toast(`You left ${project.name}.`, "success");
				navigate("/", { replace: true });
				return;
			}
			queryClient.invalidateQueries({
				queryKey: queryKeys.members(project.id),
			});
		},
	});

	if (members.isPending)
		return (
			<Busy label="Loading members" className="divide-y divide-rule">
				{["w-24", "w-32", "w-20"].map((width) => (
					<div key={width} className="flex items-center gap-3 py-3">
						<Skeleton className="size-7 rounded-full" />
						<div className="flex flex-1 flex-col gap-1.5">
							<Skeleton className={`h-3.5 ${width}`} />
							<Skeleton className="h-3 w-40" />
						</div>
						<Skeleton className="h-8 w-24" />
					</div>
				))}
			</Busy>
		);
	if (members.isError) return <ErrorText error={members.error} />;

	const isOwner = can("manage-members");

	return (
		<div className="flex flex-col gap-3">
			<ul className="divide-y divide-rule">
				{members.data.map((member) => {
					const isMe = member.userId === userId;
					const label = `${member.name}${isMe ? " (you)" : ""}`;
					return (
						<li
							key={member.userId}
							className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 py-2.5"
						>
							<Avatar id={member.userId} name={member.name} />
							<div className="flex min-w-0 flex-1 flex-col">
								<span className="truncate text-strong text-ink">
									{member.name}
									{isMe ? (
										<span className="font-normal text-muted"> (you)</span>
									) : null}
								</span>
								<span className="truncate text-small text-muted">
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
								<span className="px-2.5 text-label text-ink-2 capitalize">
									{member.role}
								</span>
							)}
							{confirming === member.userId ? (
								<span className="flex items-center gap-2">
									<Button
										variant="danger"
										size="sm"
										onClick={() => remove.mutate(member)}
										disabled={remove.isPending}
									>
										{isMe ? "Leave" : "Remove"}
									</Button>
									<Button
										variant="ghost"
										size="sm"
										onClick={() => setConfirming(null)}
									>
										Cancel
									</Button>
								</span>
							) : isMe ? (
								<Button
									variant="ghost"
									size="sm"
									onClick={() => setConfirming(member.userId)}
								>
									Leave project
								</Button>
							) : isOwner ? (
								<IconButton
									label={`Remove ${member.name}`}
									icon={<UserMinus size={16} strokeWidth={1.5} />}
									onClick={() => setConfirming(member.userId)}
								/>
							) : null}
						</li>
					);
				})}
			</ul>
			<ErrorText error={changeRole.error ?? remove.error} />
		</div>
	);
}

const ROLE_LABELS: Record<Role, string> = {
	owner: "Owner",
	editor: "Editor",
	viewer: "Viewer",
};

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
	return (
		<Menu>
			<MenuTrigger asChild>
				<Button size="sm" aria-label={label} disabled={disabled}>
					{ROLE_LABELS[value]}
					<ChevronDown
						aria-hidden
						size={16}
						strokeWidth={1.5}
						className="-mr-1 text-ink-2"
					/>
				</Button>
			</MenuTrigger>
			<MenuContent className="min-w-36">
				<MenuRadioGroup
					value={value}
					onValueChange={(next) => onChange(next as Role)}
				>
					{[...ROLES].reverse().map((role) => (
						<MenuRadioItem key={role} value={role}>
							{ROLE_LABELS[role]}
						</MenuRadioItem>
					))}
				</MenuRadioGroup>
			</MenuContent>
		</Menu>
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
		<section
			aria-labelledby={headingId}
			className="flex flex-col gap-1 rounded-card bg-surface px-4 pt-3 pb-2"
		>
			<h3 id={headingId} className="text-label text-ink-2">
				Pending invitations
			</h3>
			{invitations.isPending ? (
				<Busy label="Loading invitations" className="py-2">
					<Skeleton className="h-4 w-48" />
				</Busy>
			) : null}
			<ErrorText error={invitations.error ?? revoke.error} />
			{invitations.data?.length === 0 ? (
				<p className="py-2 text-small text-muted">
					None. Links you create appear here until they are used.
				</p>
			) : null}
			{invitations.data?.length ? (
				<ul className="divide-y divide-rule">
					{invitations.data.map((invitation) => (
						<li
							key={invitation.id}
							className="flex items-center gap-3 py-2 text-ink-2"
						>
							<span className="min-w-0 flex-1 truncate">
								{invitation.email ?? "Anyone with the link"}
							</span>
							<span className="shrink-0 text-small text-muted">
								<span className="capitalize">{invitation.role}</span>, expires{" "}
								{formatDate(invitation.expiresAt)}
							</span>
							<Button
								variant="ghost"
								size="sm"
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
