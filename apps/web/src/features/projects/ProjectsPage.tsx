import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { Button, ErrorText, formatDate, Loading } from "../../components/ui";
import { api } from "../../lib/api";
import { queryKeys } from "../../lib/query-keys";
import { CreateProjectDialog } from "./CreateProjectDialog";
import { formatLabel } from "./formats";

export function ProjectsPage() {
	const projects = useQuery({
		queryKey: queryKeys.projects,
		queryFn: api.projects.list,
	});
	const [creating, setCreating] = useState(false);

	return (
		<main className="mx-auto w-full max-w-3xl px-6 py-14">
			<div className="flex items-baseline justify-between gap-4">
				<h1 className="text-4xl">Projects</h1>
				<Button variant="primary" onClick={() => setCreating(true)}>
					New project
				</Button>
			</div>
			<div className="mt-10">
				{projects.isPending ? <Loading /> : null}
				<ErrorText error={projects.error} />
				{projects.data?.length === 0 ? (
					<p className="border-t border-rule pt-8 text-ink-soft">
						No projects yet. Start one and the Page will be waiting.
					</p>
				) : null}
				{projects.data?.length ? (
					<ul className="border-t border-rule">
						{projects.data.map((project) => (
							<li key={project.id} className="border-b border-rule">
								<Link
									to={`/p/${project.id}/script`}
									className="flex items-baseline justify-between gap-6 px-1 py-5 hover:bg-sheet"
								>
									<span className="font-serif text-xl text-ink">
										{project.name}
									</span>
									<span className="flex shrink-0 gap-4 text-sm text-muted">
										<span>{formatLabel(project.format)}</span>
										<span className="capitalize">{project.role}</span>
										<span>{formatDate(project.updatedAt)}</span>
									</span>
								</Link>
							</li>
						))}
					</ul>
				) : null}
			</div>
			<CreateProjectDialog open={creating} onOpenChange={setCreating} />
		</main>
	);
}
