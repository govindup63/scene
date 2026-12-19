import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useNavigate } from "react-router";
import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { Field } from "../../components/Field";
import { ErrorText } from "../../components/ui";
import { api } from "../../lib/api";
import type { ProjectFormat } from "../../lib/api-types";
import { queryKeys } from "../../lib/query-keys";
import { FormatPicker } from "./FormatPicker";

export function CreateProjectDialog({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const [name, setName] = useState("");
	const [format, setFormat] = useState<ProjectFormat>("film");
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const create = useMutation({
		mutationFn: api.projects.create,
		onSuccess: (project) => {
			queryClient.invalidateQueries({ queryKey: queryKeys.projects });
			navigate(`/p/${project.id}/script`);
		},
	});
	const trimmed = name.trim();

	function changeOpen(next: boolean) {
		if (!next) {
			setName("");
			setFormat("film");
			create.reset();
		}
		onOpenChange(next);
	}

	function submit(event: FormEvent) {
		event.preventDefault();
		if (trimmed) create.mutate({ name: trimmed, format });
	}

	return (
		<Dialog
			open={open}
			onOpenChange={changeOpen}
			title="New project"
			description="The format sets the page layout. You can change it later."
		>
			<form onSubmit={submit} className="flex flex-col gap-5">
				<Field
					label="Name"
					value={name}
					onChange={(event) => setName(event.target.value)}
					maxLength={200}
					required
					autoFocus
				/>
				<FormatPicker name="format" value={format} onChange={setFormat} />
				<ErrorText error={create.error} />
				<div className="flex justify-end gap-2">
					<Button variant="ghost" onClick={() => changeOpen(false)}>
						Cancel
					</Button>
					<Button
						type="submit"
						variant="primary"
						disabled={!trimmed || create.isPending}
					>
						Create project
					</Button>
				</div>
			</form>
		</Dialog>
	);
}
