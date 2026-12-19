import { can } from "@scene/shared";
import { UserPlus } from "lucide-react";
import { useState } from "react";
import { Link, Outlet, useParams } from "react-router";
import { Button } from "../../components/Button";
import { NotFound } from "../../components/NotFound";
import { SegmentedLinks } from "../../components/Segmented";
import { Skeleton } from "../../components/Skeleton";
import { CrumbSeparator, TopBar } from "../../components/TopBar";
import { Busy, ErrorText } from "../../components/ui";
import { isApiError } from "../../lib/api";
import { useSession } from "../auth/session";
import { ExportSlot, PresenceSlot } from "./HeaderSlots";
import { MembersPanel } from "./MembersPanel";
import { ProjectProvider } from "./ProjectContext";
import { ProjectMenu } from "./ProjectMenu";
import { useProjectQuery } from "./useProjectRole";

function ProjectsCrumb() {
	return (
		<li>
			<Link to="/" className="rounded-control px-1 text-ink-2 hover:text-ink">
				Projects
			</Link>
		</li>
	);
}

export function ProjectLayout() {
	const projectId = useParams().projectId ?? "";
	const session = useSession();
	const query = useProjectQuery(projectId);
	const [membersOpen, setMembersOpen] = useState(false);

	if (query.isPending || query.isError || session.status !== "signed-in") {
		let body = <Busy label="Loading project" className="flex-1" />;
		if (isApiError(query.error, "not_found")) body = <NotFound />;
		else if (query.isError)
			body = (
				<main className="mx-auto max-w-md px-6 py-24">
					<ErrorText error={query.error} />
				</main>
			);
		return (
			<>
				<TopBar
					crumbs={
						<>
							<ProjectsCrumb />
							{query.isPending ? (
								<>
									<CrumbSeparator />
									<li aria-hidden>
										<Skeleton className="h-4 w-28" />
									</li>
								</>
							) : null}
						</>
					}
				/>
				{body}
			</>
		);
	}

	const { project, role } = query.data;

	return (
		<ProjectProvider project={project} role={role} userId={session.me.id}>
			<TopBar
				crumbs={
					<>
						<ProjectsCrumb />
						<CrumbSeparator />
						<li className="flex min-w-0 items-center gap-2">
							<ProjectMenu />
							{can(role, "edit") ? null : (
								<span className="shrink-0 rounded-control border border-rule px-1.5 text-small text-ink-2">
									Read only
								</span>
							)}
						</li>
					</>
				}
				center={
					<SegmentedLinks
						label="Project"
						items={[
							{ to: `/p/${project.id}/script`, label: "Script" },
							{ to: `/p/${project.id}/desk`, label: "Desk" },
						]}
					/>
				}
				actions={
					<>
						<PresenceSlot />
						{/* Secondary, not solid ink: nothing in the bar should outweigh the page. */}
						<Button
							variant="secondary"
							size="sm"
							className="mx-1"
							icon={<UserPlus size={16} strokeWidth={1.5} />}
							onClick={() => setMembersOpen(true)}
						>
							Share
						</Button>
						<ExportSlot />
					</>
				}
			/>
			<main className="flex flex-1 flex-col">
				<Outlet />
			</main>
			<MembersPanel open={membersOpen} onOpenChange={setMembersOpen} />
		</ProjectProvider>
	);
}
