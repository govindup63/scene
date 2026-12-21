import { useQueryClient } from "@tanstack/react-query";
import { Keyboard, LogOut, Shield } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { useSession } from "../features/auth/session";
import { signOut } from "../lib/auth";
import { Avatar } from "./Avatar";
import { buttonClass } from "./Button";
import {
	Menu,
	MenuContent,
	MenuItem,
	MenuLabel,
	MenuSeparator,
	MenuTrigger,
} from "./Menu";
import { useShortcutSheet } from "./ShortcutSheet";
import { ThemeSwitch } from "./ThemeSwitch";
import { Tooltip } from "./Tooltip";
import { useToast } from "./toast";

// The logo mark (docs/assets/mark-*.svg) in the theme's colours. The band keeps the logo's own
// yellow in both themes, which is why it is a literal and not a token.
export function SceneMark({ className = "" }: { className?: string }) {
	return (
		<svg
			viewBox="14 10 34 44"
			width="15.5"
			height="20"
			aria-hidden="true"
			className={className}
		>
			<path d="M14 10h24l10 10v34H14z" fill="var(--color-ink)" />
			<path d="M38 10v10h10z" fill="var(--color-muted)" />
			<rect x="18" y="26" width="26" height="6" rx="1" fill="#ffe566" />
			<rect
				x="18"
				y="37"
				width="20"
				height="3"
				rx="0.75"
				fill="var(--color-surface)"
				opacity="0.7"
			/>
			<rect
				x="18"
				y="44"
				width="24"
				height="3"
				rx="0.75"
				fill="var(--color-surface)"
				opacity="0.7"
			/>
		</svg>
	);
}

function AccountMenu() {
	const session = useSession();
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const toast = useToast();
	const showShortcuts = useShortcutSheet();
	if (session.status !== "signed-in") return null;
	const me = session.me;

	async function handleSignOut() {
		try {
			await signOut();
			queryClient.clear();
			navigate("/sign-in", { replace: true });
		} catch {
			toast("Could not sign out. Try again.", "error");
		}
	}

	return (
		<Menu>
			<Tooltip content={me.name}>
				<MenuTrigger
					aria-label={`Account: ${me.name}`}
					className={buttonClass({ variant: "ghost", iconOnly: true })}
				>
					<Avatar id={me.id} name={me.name} />
				</MenuTrigger>
			</Tooltip>
			<MenuContent className="min-w-60">
				<MenuLabel className="flex flex-col gap-0.5">
					<span className="text-strong text-ink">{me.name}</span>
					<span>{me.email}</span>
				</MenuLabel>
				<MenuSeparator />
				{me.isAdmin ? (
					<MenuItem asChild>
						<Link to="/admin">
							<Shield
								aria-hidden
								size={16}
								strokeWidth={1.5}
								className="text-ink-2"
							/>
							Admin
						</Link>
					</MenuItem>
				) : null}
				<MenuItem
					icon={<Keyboard size={16} strokeWidth={1.5} />}
					shortcut="?"
					onSelect={showShortcuts}
				>
					Keyboard shortcuts
				</MenuItem>
				<MenuSeparator />
				<MenuItem
					icon={<LogOut size={16} strokeWidth={1.5} />}
					onSelect={handleSignOut}
				>
					Sign out
				</MenuItem>
			</MenuContent>
		</Menu>
	);
}

// The one bar on every signed-in screen (DESIGN.md, "The frame"). The right-hand group is laid out
// from the right edge, so the theme switch and the account menu never move, and the actions
// before them only grow leftwards. On a narrow window the right-hand group keeps its width and the
// breadcrumb gives way, so the centre control is never drawn under Share.
export function TopBar({
	crumbs,
	center,
	actions,
}: {
	crumbs: ReactNode;
	center?: ReactNode;
	actions?: ReactNode;
}) {
	return (
		<header className="sticky top-0 z-sticky grid h-12 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(max-content,1fr)] items-center gap-4 border-b border-rule bg-surface pr-2 pl-3">
			<div className="flex min-w-0 items-center gap-2">
				<Link
					to="/"
					aria-label="Scene"
					className="flex size-8 shrink-0 items-center justify-center rounded-control hover:bg-ink/6"
				>
					<SceneMark />
				</Link>
				<nav aria-label="Breadcrumb" className="min-w-0">
					<ol className="flex min-w-0 items-center gap-1 text-label">
						{crumbs}
					</ol>
				</nav>
			</div>
			<div className="flex justify-center">{center}</div>
			<div className="flex min-w-0 items-center justify-end gap-1">
				{actions}
				<ThemeSwitch className="ml-2" />
				<AccountMenu />
			</div>
		</header>
	);
}

export function CrumbSeparator() {
	return (
		<li aria-hidden className="text-muted">
			/
		</li>
	);
}
