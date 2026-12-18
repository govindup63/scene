import type { ReactNode } from "react";
import { Link } from "react-router";

export function AuthLayout({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) {
	return (
		<main className="mx-auto flex min-h-screen w-full max-w-sm flex-col justify-center px-6 py-16">
			<Link
				to="/"
				className="mb-12 self-start font-serif text-xl tracking-wide text-ink-soft"
			>
				Scene
			</Link>
			<h1 className="mb-8 text-4xl">{title}</h1>
			{children}
		</main>
	);
}
