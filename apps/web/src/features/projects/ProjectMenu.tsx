import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import {
	Menu,
	MenuContent,
	MenuItem,
	MenuSeparator,
	MenuTrigger,
} from "../../components/Menu";
import { useProject } from "./ProjectContext";
import {
	DeleteProjectDialog,
	FormatDialog,
	RenameProjectDialog,
} from "./ProjectSettingsPage";

type Open = "rename" | "format" | "delete" | null;

// The project's name in the breadcrumb. For people who may change the project, it opens a menu.
export function ProjectMenu() {
	const { project, can } = useProject();
	const navigate = useNavigate();
	const [open, setOpen] = useState<Open>(null);
	const close = (next: boolean) => {
		if (!next) setOpen(null);
	};

	if (!can("rename-project")) {
		return (
			<h1 className="truncate px-1 text-strong" title={project.name}>
				{project.name}
			</h1>
		);
	}

	return (
		<>
			<h1 className="min-w-0 text-strong">
				<Menu>
					<MenuTrigger className="flex h-8 max-w-full min-w-0 items-center gap-1 rounded-control px-1.5 hover:bg-ink/6 data-[state=open]:bg-ink/6">
						<span className="truncate">{project.name}</span>
						<ChevronDown
							aria-hidden
							size={14}
							strokeWidth={1.5}
							className="shrink-0 text-muted"
						/>
					</MenuTrigger>
					<MenuContent align="start">
						<MenuItem onSelect={() => setOpen("rename")}>Rename…</MenuItem>
						<MenuItem onSelect={() => setOpen("format")}>Format…</MenuItem>
						<MenuItem onSelect={() => navigate(`/p/${project.id}/settings`)}>
							Settings
						</MenuItem>
						{can("delete-project") ? (
							<>
								<MenuSeparator />
								<MenuItem danger onSelect={() => setOpen("delete")}>
									Delete project…
								</MenuItem>
							</>
						) : null}
					</MenuContent>
				</Menu>
			</h1>
			{open === "rename" ? (
				<RenameProjectDialog open onOpenChange={close} />
			) : null}
			{open === "format" ? <FormatDialog open onOpenChange={close} /> : null}
			{open === "delete" ? (
				<DeleteProjectDialog open onOpenChange={close} />
			) : null}
		</>
	);
}
