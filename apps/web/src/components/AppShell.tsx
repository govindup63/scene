import * as Menu from "@radix-ui/react-dropdown-menu";
import { useQueryClient } from "@tanstack/react-query";
import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { useSession } from "../features/auth/session";
import { signOut } from "../lib/auth";
import { useToast } from "./toast";

const navClass = ({ isActive }: { isActive: boolean }) =>
	`rounded-md px-2.5 py-1.5 text-sm ${isActive ? "text-ink" : "text-muted hover:text-ink"}`;

export function AppShell() {
	const session = useSession();
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const toast = useToast();
	const me = session.status === "signed-in" ? session.me : null;

	async function handleSignOut() {
		try {
			await signOut();
			queryClient.clear();
			navigate("/sign-in", { replace: true });
		} catch {
			toast("Could not sign out. Try again.");
		}
	}

	return (
		<div className="flex min-h-screen flex-col">
			<header className="border-b border-rule">
				<div className="mx-auto flex h-12 max-w-6xl items-center gap-4 px-6">
					<Link to="/" className="font-serif text-lg tracking-wide text-ink">
						Scene
					</Link>
					<nav aria-label="Main" className="flex items-center gap-1">
						<NavLink to="/" end className={navClass}>
							Projects
						</NavLink>
						{me?.isAdmin ? (
							<NavLink to="/admin" className={navClass}>
								Admin
							</NavLink>
						) : null}
					</nav>
					{me ? (
						<Menu.Root>
							<Menu.Trigger className="ml-auto rounded-md px-2.5 py-1.5 text-sm text-ink-soft hover:text-ink">
								{me.name}
							</Menu.Trigger>
							<Menu.Portal>
								<Menu.Content
									align="end"
									sideOffset={6}
									className="min-w-52 rounded-md border border-rule bg-sheet p-1 shadow-md"
								>
									<Menu.Label className="px-3 py-2 text-xs text-muted">
										{me.email}
									</Menu.Label>
									<Menu.Separator className="my-1 h-px bg-rule" />
									<Menu.Item
										onSelect={handleSignOut}
										className="cursor-pointer rounded px-3 py-2 text-sm text-ink outline-none data-highlighted:bg-accent-soft"
									>
										Sign out
									</Menu.Item>
								</Menu.Content>
							</Menu.Portal>
						</Menu.Root>
					) : null}
				</div>
			</header>
			<div className="flex flex-1 flex-col">
				<Outlet />
			</div>
		</div>
	);
}
