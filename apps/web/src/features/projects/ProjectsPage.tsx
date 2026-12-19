import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { Skeleton } from "../../components/Skeleton";
import { Tooltip } from "../../components/Tooltip";
import { Busy, ErrorText } from "../../components/ui";
import { api } from "../../lib/api";
import type { ProjectSummary } from "../../lib/api-types";
import { queryKeys } from "../../lib/query-keys";
import { CreateProjectDialog } from "./CreateProjectDialog";
import { formatLabel } from "./formats";
import { exactTime, relativeTime } from "./relative-time";

// Name, then format, role, and last edited in fixed columns so they line up down the list.
const ROW =
	"grid grid-cols-[minmax(0,1fr)_8rem_5rem_8.5rem] items-center gap-6";

export function ProjectsPage() {
	const projects = useQuery({
		queryKey: queryKeys.projects,
		queryFn: api.projects.list,
	});
	const [creating, setCreating] = useState(false);
	const empty = projects.data?.length === 0;
	const newProject = (
		<Button
			variant="primary"
			icon={<Plus size={16} strokeWidth={1.5} />}
			onClick={() => setCreating(true)}
		>
			New project
		</Button>
	);

	return (
		<main className="mx-auto w-full max-w-4xl px-8 pt-16 pb-24">
			<div className="flex items-end justify-between gap-4">
				<h1 className="text-display">Projects</h1>
				{projects.data?.length ? newProject : null}
			</div>
			<div className="mt-8">
				{projects.isPending ? <ListSkeleton /> : null}
				<ErrorText error={projects.error} />
				{empty ? (
					<EmptyState action={newProject} className="border-t border-rule">
						Start your first script. Name it, pick a format, and the page is
						ready.
					</EmptyState>
				) : null}
				{projects.data?.length ? (
					<ProjectList projects={projects.data} />
				) : null}
			</div>
			<CreateProjectDialog open={creating} onOpenChange={setCreating} />
		</main>
	);
}

function ProjectList({ projects }: { projects: ProjectSummary[] }) {
	const now = new Date();
	return (
		<div>
			<div
				aria-hidden
				className={`${ROW} border-b border-rule px-3 pb-2 text-small text-muted`}
			>
				<span>Name</span>
				<span>Format</span>
				<span>Role</span>
				<span className="text-right">Last edited</span>
			</div>
			<ul>
				{projects.map((project) => (
					<li key={project.id} className="border-b border-rule">
						<Link
							to={`/p/${project.id}/script`}
							className={`${ROW} group -mx-px h-14 rounded-control px-3 transition-colors duration-press hover:bg-ink/4 focus-visible:bg-ink/4`}
						>
							<span className="truncate text-strong text-ink group-hover:underline group-hover:decoration-rule-strong group-hover:underline-offset-4">
								{project.name}
							</span>
							<span className="truncate text-ink-2">
								{formatLabel(project.format)}
							</span>
							<span className="text-ink-2 capitalize">{project.role}</span>
							<Tooltip content={exactTime(project.updatedAt)} side="top">
								<time
									dateTime={project.updatedAt}
									className="justify-self-end text-ink-2 tabular-nums"
								>
									{relativeTime(project.updatedAt, now)}
								</time>
							</Tooltip>
						</Link>
					</li>
				))}
			</ul>
		</div>
	);
}

function ListSkeleton() {
	return (
		<Busy label="Loading projects">
			<div className="border-b border-rule pb-2">
				<Skeleton className="h-4 w-12" />
			</div>
			{["w-1/2", "w-1/3", "w-2/5"].map((width) => (
				<div key={width} className={`${ROW} h-14 border-b border-rule px-3`}>
					<Skeleton className={`h-4 ${width}`} />
					<Skeleton className="h-4 w-16" />
					<Skeleton className="h-4 w-12" />
					<Skeleton className="h-4 w-24 justify-self-end" />
				</div>
			))}
		</Busy>
	);
}
