import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";
import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { Field } from "../../components/Field";
import { CopyField, ErrorText } from "../../components/ui";
import { api } from "../../lib/api";
import type { InvitableRole } from "../../lib/api-types";
import { queryKeys } from "../../lib/query-keys";
import { useProject } from "./ProjectContext";

const ROLE_CHOICES: {
	value: InvitableRole;
	label: string;
	description: string;
}[] = [
	{
		value: "viewer",
		label: "Viewer",
		description: "Can read everything, cannot change anything.",
	},
	{
		value: "editor",
		label: "Editor",
		description: "Can write the script and use the Desk.",
	},
];

export function InviteDialog({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { project } = useProject();
	const roleName = useId();
	const queryClient = useQueryClient();
	const [email, setEmail] = useState("");
	const [role, setRole] = useState<InvitableRole>("viewer");
	const create = useMutation({
		mutationFn: () => {
			const trimmed = email.trim();
			return api.invitations.create(
				project.id,
				trimmed ? { email: trimmed, role } : { role },
			);
		},
		onSuccess: () =>
			queryClient.invalidateQueries({
				queryKey: queryKeys.invitations(project.id),
			}),
	});

	function changeOpen(next: boolean) {
		if (!next) {
			setEmail("");
			setRole("viewer");
			create.reset();
		}
		onOpenChange(next);
	}

	function submit(event: FormEvent) {
		event.preventDefault();
		create.mutate();
	}

	return (
		<Dialog
			open={open}
			onOpenChange={changeOpen}
			title="Invite people"
			description={`Create a link that adds someone to ${project.name}. Send it to them yourself.`}
		>
			{create.data ? (
				<div className="flex flex-col gap-4">
					<CopyField
						label="Invitation link"
						value={new URL(create.data.url, window.location.origin).href}
					/>
					<p className="text-small text-muted">
						This link is shown only once.{" "}
						{create.data.invitation.email
							? `Only ${create.data.invitation.email} can use it.`
							: "Anyone who has it can join, once."}
					</p>
					<div className="flex justify-end gap-2">
						<Button variant="ghost" onClick={() => create.reset()}>
							Invite someone else
						</Button>
						<Button variant="primary" onClick={() => changeOpen(false)}>
							Done
						</Button>
					</div>
				</div>
			) : (
				<form onSubmit={submit} className="flex flex-col gap-5">
					<Field
						label="Email (optional)"
						type="email"
						value={email}
						onChange={(event) => setEmail(event.target.value)}
						hint="When set, only the account with this email can accept."
					/>
					<fieldset className="flex flex-col gap-2">
						<legend className="mb-1.5 text-label text-ink">Role</legend>
						{ROLE_CHOICES.map((choice) => (
							<label key={choice.value} className="choice-card">
								<input
									type="radio"
									name={roleName}
									value={choice.value}
									checked={role === choice.value}
									onChange={() => setRole(choice.value)}
								/>
								<span className="flex flex-col">
									<span className="text-label text-ink">{choice.label}</span>
									<span className="text-small text-muted">
										{choice.description}
									</span>
								</span>
							</label>
						))}
					</fieldset>
					<ErrorText error={create.error} />
					<div className="flex justify-end gap-2">
						<Button variant="ghost" onClick={() => changeOpen(false)}>
							Cancel
						</Button>
						<Button type="submit" variant="primary" disabled={create.isPending}>
							Create link
						</Button>
					</div>
				</form>
			)}
		</Dialog>
	);
}
