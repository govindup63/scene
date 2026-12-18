import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useNavigate } from "react-router";
import { NotFound } from "../../components/NotFound";
import { useToast } from "../../components/toast";
import { Button, ErrorText, Modal, TextField } from "../../components/ui";
import { api } from "../../lib/api";
import type { ProjectFormat } from "../../lib/api-types";
import { queryKeys } from "../../lib/query-keys";
import { FormatPicker } from "./FormatPicker";
import { useProject } from "./ProjectContext";

export function ProjectSettingsPage() {
	const { project, role, can } = useProject();
	const queryClient = useQueryClient();
	const toast = useToast();
	const [name, setName] = useState(project.name);
	const [format, setFormat] = useState<ProjectFormat>(project.format);
	const [deleting, setDeleting] = useState(false);

	const save = useMutation({
		mutationFn: () =>
			api.projects.update(project.id, { name: name.trim(), format }),
		onSuccess: (updated) => {
			queryClient.setQueryData(queryKeys.project(project.id), {
				project: updated,
				role,
			});
			queryClient.invalidateQueries({ queryKey: queryKeys.projects });
			toast("Project saved.");
		},
	});

	if (!can("rename-project")) return <NotFound />;

	function submit(event: FormEvent) {
		event.preventDefault();
		save.mutate();
	}

	const unchanged = name.trim() === project.name && format === project.format;

	return (
		<div className="mx-auto w-full max-w-xl px-6 py-12">
			<h2 className="text-2xl">Settings</h2>
			<form onSubmit={submit} className="mt-8 flex flex-col gap-6">
				<TextField
					label="Project name"
					value={name}
					onChange={(event) => setName(event.target.value)}
					maxLength={200}
					required
				/>
				<FormatPicker name="format" value={format} onChange={setFormat} />
				<ErrorText error={save.error} />
				<div>
					<Button
						type="submit"
						variant="primary"
						disabled={!name.trim() || unchanged || save.isPending}
					>
						Save
					</Button>
				</div>
			</form>
			{can("delete-project") ? (
				<section className="mt-16 border-t border-rule pt-8">
					<h3 className="text-lg">Delete this project</h3>
					<p className="mt-2 text-sm text-ink-soft">
						Deleting removes the script, every board, every uploaded file, and
						every member's access. It cannot be undone.
					</p>
					<Button
						variant="danger"
						className="mt-4"
						onClick={() => setDeleting(true)}
					>
						Delete project
					</Button>
					<DeleteProjectDialog open={deleting} onOpenChange={setDeleting} />
				</section>
			) : null}
		</div>
	);
}

function DeleteProjectDialog({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { project } = useProject();
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const toast = useToast();
	const [typed, setTyped] = useState("");
	const remove = useMutation({
		mutationFn: () => api.projects.remove(project.id, typed),
		onSuccess: () => {
			queryClient.removeQueries({ queryKey: queryKeys.project(project.id) });
			queryClient.invalidateQueries({ queryKey: queryKeys.projects });
			toast(`${project.name} was deleted.`);
			navigate("/", { replace: true });
		},
	});

	function changeOpen(next: boolean) {
		if (!next) {
			setTyped("");
			remove.reset();
		}
		onOpenChange(next);
	}

	function submit(event: FormEvent) {
		event.preventDefault();
		if (typed === project.name) remove.mutate();
	}

	return (
		<Modal
			open={open}
			onOpenChange={changeOpen}
			title={`Delete ${project.name}?`}
			description="The script, boards, files, and memberships are removed for everyone. This cannot be undone."
		>
			<form onSubmit={submit} className="flex flex-col gap-5">
				<TextField
					label={`Type ${project.name} to confirm`}
					value={typed}
					onChange={(event) => setTyped(event.target.value)}
					autoComplete="off"
					spellCheck={false}
				/>
				<ErrorText error={remove.error} />
				<div className="flex justify-end gap-2">
					<Button variant="quiet" onClick={() => changeOpen(false)}>
						Cancel
					</Button>
					<Button
						type="submit"
						variant="danger"
						disabled={typed !== project.name || remove.isPending}
					>
						Delete forever
					</Button>
				</div>
			</form>
		</Modal>
	);
}
