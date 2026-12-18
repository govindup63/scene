import { can } from "@scene/shared";
import { useState } from "react";
import { Link, NavLink, Outlet, useParams } from "react-router";
import { NotFound } from "../../components/NotFound";
import { Button, ErrorText, Loading } from "../../components/ui";
import { isApiError } from "../../lib/api";
import { useSession } from "../auth/session";
import { formatLabel } from "./formats";
import { ExportSlot, PresenceSlot } from "./HeaderSlots";
import { MembersPanel } from "./MembersPanel";
import { ProjectProvider } from "./ProjectContext";
import { useProjectQuery } from "./useProjectRole";

const tabClass = ({ isActive }: { isActive: boolean }) =>
	`border-b-2 px-1 pb-2.5 text-sm ${isActive ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"}`;

export function ProjectLayout() {
	const projectId = useParams().projectId ?? "";
	const session = useSession();
	const query = useProjectQuery(projectId);
	const [membersOpen, setMembersOpen] = useState(false);

	if (query.isPending) return <Loading />;
	if (isApiError(query.error, "not_found")) return <NotFound />;
	if (query.isError) {
		return (
			<main className="mx-auto max-w-md px-6 py-24">
				<ErrorText error={query.error} />
			</main>
		);
	}
	if (session.status !== "signed-in") return <Loading />;

	const { project, role } = query.data;

	return (
		<ProjectProvider project={project} role={role} userId={session.me.id}>
			<header className="border-b border-rule">
				<div className="mx-auto flex max-w-6xl flex-wrap items-end gap-x-8 gap-y-3 px-6 pt-6">
					<div className="flex min-w-0 flex-col gap-1 pb-3">
						<div className="flex items-center gap-3 text-xs text-muted">
							<span>{formatLabel(project.format)}</span>
							{can(role, "edit") ? null : (
								<span className="rounded-full border border-rule px-2 py-0.5 text-ink-soft">
									Read only
								</span>
							)}
						</div>
						<h1 className="truncate text-3xl">{project.name}</h1>
					</div>
					<nav aria-label="Project" className="flex gap-6 self-end">
						<NavLink to="script" className={tabClass}>
							Script
						</NavLink>
						<NavLink to="desk" className={tabClass}>
							Desk
						</NavLink>
					</nav>
					<div className="ml-auto flex items-center gap-2 pb-3">
						<PresenceSlot />
						<ExportSlot />
						<Button variant="quiet" onClick={() => setMembersOpen(true)}>
							Members
						</Button>
						{can(role, "rename-project") ? (
							<Link
								to="settings"
								className="rounded-md px-3.5 py-2 text-sm font-medium text-ink-soft hover:text-ink"
							>
								Settings
							</Link>
						) : null}
					</div>
				</div>
			</header>
			<main className="flex flex-1 flex-col">
				<Outlet />
			</main>
			<MembersPanel open={membersOpen} onOpenChange={setMembersOpen} />
		</ProjectProvider>
	);
}
