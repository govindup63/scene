import { Link, Outlet, useMatch } from "react-router";
import { ShortcutSheetProvider } from "./ShortcutSheet";
import { CrumbSeparator, TopBar } from "./TopBar";

function Crumbs() {
	const admin = useMatch("/admin");
	if (!admin) {
		return (
			<li>
				<span aria-current="page" className="px-1 text-strong">
					Projects
				</span>
			</li>
		);
	}
	return (
		<>
			<li>
				<Link to="/" className="rounded-control px-1 text-ink-2 hover:text-ink">
					Projects
				</Link>
			</li>
			<CrumbSeparator />
			<li>
				<span aria-current="page" className="px-1 text-strong">
					Admin
				</span>
			</li>
		</>
	);
}

export function AppShell() {
	// A project draws its own bar, with the project's controls in it.
	const inProject = useMatch("/p/:projectId/*");
	return (
		<ShortcutSheetProvider>
			<div className="flex min-h-screen flex-col">
				{inProject ? null : <TopBar crumbs={<Crumbs />} />}
				<div className="flex flex-1 flex-col">
					<Outlet />
				</div>
			</div>
		</ShortcutSheetProvider>
	);
}
