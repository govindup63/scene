import type { ReactNode } from "react";
import { Link } from "react-router";
import { Skeleton } from "../../components/Skeleton";
import { ThemeSwitch } from "../../components/ThemeSwitch";
import { SceneMark } from "../../components/TopBar";
import { Busy } from "../../components/ui";

function AuthFrame({
	children,
	footer,
}: {
	children: ReactNode;
	footer?: ReactNode;
}) {
	return (
		<main className="relative flex min-h-screen flex-col items-center justify-center px-6 py-20">
			<div className="absolute top-3 right-3">
				<ThemeSwitch />
			</div>
			<Link
				to="/"
				className="mb-6 flex items-center gap-2 rounded-control px-1 text-strong text-ink"
			>
				<SceneMark />
				Scene
			</Link>
			<div className="w-full max-w-[400px] rounded-page bg-page px-10 pt-9 pb-10 text-ink shadow-page">
				{children}
			</div>
			{footer ? (
				<div className="mt-6 flex max-w-[400px] flex-col items-center gap-1 text-center text-ink-2">
					{footer}
				</div>
			) : null}
		</main>
	);
}

// The one place the interface quotes a script: the heading is set as a scene heading, while
// screen readers hear the plain title.
export function AuthLayout({
	title,
	scene,
	footer,
	children,
}: {
	title: string;
	// The location in "INT. SCENE - <scene>".
	scene: string;
	footer?: ReactNode;
	children: ReactNode;
}) {
	return (
		<AuthFrame footer={footer}>
			<h1
				aria-label={title}
				className="mb-8 font-script text-script font-bold text-ink"
			>
				INT. SCENE - {scene}
			</h1>
			{children}
		</AuthFrame>
	);
}

export function AuthLoading() {
	return (
		<AuthFrame>
			<Busy label="Loading" className="flex flex-col gap-5">
				<Skeleton className="mb-3 h-4 w-3/5" />
				<Skeleton className="h-8" />
				<Skeleton className="h-8" />
				<Skeleton className="h-8" />
			</Busy>
		</AuthFrame>
	);
}

// A state the reader needs to understand before anything else: first account, invite only, an
// expired link, the wrong account.
export function Notice({
	tone = "plain",
	children,
}: {
	tone?: "plain" | "warning";
	children: ReactNode;
}) {
	return (
		<div
			role="note"
			className={`rounded-card border px-3.5 py-3 ${tone === "warning" ? "border-danger text-ink" : "border-rule bg-surface text-ink-2"}`}
		>
			{children}
		</div>
	);
}

export const authLink = "text-ink underline underline-offset-2";
