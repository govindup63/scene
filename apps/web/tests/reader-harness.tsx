import { randomUUID } from "node:crypto";
import type { ProjectReaderState, Role } from "@scene/shared";
import { QueryClient } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { useMarginOpen } from "../src/features/characters/margin";
import {
	type ProjectContextValue,
	ProjectProvider,
	useProject,
} from "../src/features/projects/ProjectContext";
import {
	FocusAsk,
	ReaderToolbarButton,
	SidePanel,
	useScriptReader,
} from "../src/features/reader/script";
import { Providers } from "../src/providers";
import { type MockResponse, mockFetch, signedIn } from "./helpers";
import { renderAt } from "./render";

type Routes = Record<
	string,
	MockResponse | ((init: RequestInit) => MockResponse)
>;

export const connected: ProjectReaderState = {
	connected: true,
	enabled: false,
	canUse: false,
	providerLabel: "OpenRouter",
	model: "anthropic/claude-sonnet-5.5",
	destination:
		"OpenRouter, which passes it to the provider of the model you chose",
	transcription: false,
	images: true,
	enabledBy: null,
};
export const on: ProjectReaderState = {
	...connected,
	enabled: true,
	canUse: true,
	enabledBy: { name: "Asha" },
};
export const notConnected: ProjectReaderState = {
	connected: false,
	enabled: false,
	canUse: false,
	providerLabel: null,
	model: null,
	destination: null,
	transcription: false,
	images: true,
	enabledBy: null,
};

export const admin = {
	"GET /api/me": {
		body: {
			user: { id: "u1", name: "Asha", email: "a@example.com", isAdmin: true },
		},
	},
};

export function project(id: string) {
	return {
		id,
		name: "Monsoon",
		format: "film" as const,
		createdAt: "",
		updatedAt: "",
	};
}

// The Desk, rendered through the whole app.
export function desk({
	role = "owner",
	reader,
	me = signedIn,
	extra = () => ({}),
}: {
	role?: Role;
	reader: ProjectReaderState | (() => ProjectReaderState);
	me?: typeof signedIn;
	extra?: (projectId: string) => Routes;
}) {
	const id = `p-${randomUUID()}`;
	const fetchMock = mockFetch({
		...me,
		[`GET /api/projects/${id}`]: { body: { project: project(id), role } },
		[`GET /api/projects/${id}/boards`]: {
			body: { boards: [{ id: "b1", name: "Desk", position: 0 }] },
		},
		[`GET /api/projects/${id}/reader`]: () => ({
			body: typeof reader === "function" ? reader() : reader,
		}),
		...extra(id),
	});
	renderAt(`/p/${id}/desk/b1`);
	return { id, fetchMock };
}

export async function boardBar() {
	return screen.findByRole("heading", { name: "Desk", level: 2 });
}

// A project screen with the Script's panel, as PageEditor puts it together.
export const captured: { context: ProjectContextValue | null } = {
	context: null,
};
function ScriptHarness({ focus = false }: { focus?: boolean }) {
	const context = useProject();
	captured.context = context;
	const [marginOpen, toggleMargin] = useMarginOpen(context.project.id);
	const reader = useScriptReader({
		marginOpen,
		toggleMargin,
		focus,
		synced: true,
	});
	return (
		<>
			<ReaderToolbarButton reader={reader} />
			{marginOpen && !focus ? (
				<SidePanel reader={reader} drawer={false} onClose={toggleMargin} />
			) : null}
			{reader.focusAskOpen ? <FocusAsk onClose={reader.closeFocusAsk} /> : null}
		</>
	);
}

function LocationProbe() {
	const location = useLocation();
	return (
		<output data-testid="where">{location.pathname + location.search}</output>
	);
}

export function script({
	role = "owner",
	reader,
	focus = false,
	extra = () => ({}),
}: {
	role?: Role;
	reader: () => ProjectReaderState;
	focus?: boolean;
	extra?: (projectId: string) => Routes;
}) {
	const id = `p-${randomUUID()}`;
	const fetchMock = mockFetch({
		...signedIn,
		[`GET /api/projects/${id}/reader`]: () => ({ body: reader() }),
		[`GET /api/projects/${id}/characters`]: { body: { characters: [] } },
		[`GET /api/projects/${id}/boards`]: { body: { boards: [] } },
		...extra(id),
	});
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	render(
		<MemoryRouter initialEntries={[`/p/${id}/script`]}>
			<Providers queryClient={queryClient}>
				<ProjectProvider project={project(id)} role={role} userId="u1">
					<ScriptHarness focus={focus} />
					<LocationProbe />
				</ProjectProvider>
			</Providers>
		</MemoryRouter>,
	);
	return { id, fetchMock };
}
