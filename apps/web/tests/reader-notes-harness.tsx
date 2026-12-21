import { randomUUID } from "node:crypto";
import type { ProjectReaderState, Role } from "@scene/shared";
import { QueryClient } from "@tanstack/react-query";
import { cleanup, render } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { MemoryRouter } from "react-router";
import { vi } from "vitest";
import type * as Y from "yjs";
import { useMarginOpen } from "../src/features/characters/margin";
import { setPageState } from "../src/features/page/context";
import {
	ProjectProvider,
	useProject,
} from "../src/features/projects/ProjectContext";
import { ReaderNoteMarks } from "../src/features/reader/notes/marks";
import { NoteMarks } from "../src/features/reader/notes/NoteMarks";
import { PencilLayer } from "../src/features/reader/pencil/PencilLayer";
import { ReaderPencil } from "../src/features/reader/pencil/suggestion";
import {
	PencilToolbarButton,
	ReaderToolbarButton,
	SidePanel,
	useScriptReader,
} from "../src/features/reader/script";
import { Providers } from "../src/providers";
import { type MockResponse, mockFetch, signedIn } from "./helpers";
import { project } from "./reader-harness";
import { boundEditor } from "./reader-notes-helpers";

// The Script's toolbar button, panel, and margin marks, as PageEditor puts them together, over
// a real editor bound to `doc`.
function Harness({ editor, focus }: { editor: Editor; focus: boolean }) {
	const { project } = useProject();
	const [marginOpen, toggleMargin] = useMarginOpen(project.id);
	const reader = useScriptReader({
		marginOpen,
		toggleMargin,
		focus,
		synced: true,
	});
	return (
		<>
			<ReaderToolbarButton reader={reader} />
			<PencilToolbarButton reader={reader} />
			{marginOpen && !focus ? (
				<SidePanel reader={reader} drawer={false} onClose={toggleMargin} />
			) : null}
			<NoteMarks editor={editor} onSelect={reader.showNote} inPlace={focus} />
			<PencilLayer editor={editor} />
		</>
	);
}

const editors: Editor[] = [];

export function destroyEditors() {
	cleanup();
	for (const editor of editors.splice(0)) {
		editor.view.dom.remove();
		editor.destroy();
	}
}

type Route = MockResponse | ((init: RequestInit) => MockResponse);

export function notesScript({
	doc,
	role = "owner",
	reader,
	notes,
	suggest,
	focus = false,
}: {
	doc: Y.Doc;
	// Focus mode: the panel is hidden.
	focus?: boolean;
	role?: Role;
	reader: ProjectReaderState;
	// Answers POST .../reader/notes; a promise holds the answer back.
	notes?: (body: unknown) => Route | Promise<Route>;
	// Answers POST .../reader/suggest, usually with a live stream.
	suggest?: (body: unknown, signal: AbortSignal) => Response;
}) {
	const id = `p-${randomUUID()}`;
	const editor = boundEditor(doc, [
		ReaderNoteMarks.configure({ document: doc }),
		ReaderPencil,
	]);
	editors.push(editor);
	setPageState({ editor, doc });
	const fallback = mockFetch({
		...signedIn,
		[`GET /api/projects/${id}/reader`]: { body: reader },
		[`GET /api/projects/${id}/characters`]: { body: { characters: [] } },
		[`GET /api/projects/${id}/boards`]: { body: { boards: [] } },
	});
	const requests: unknown[] = [];
	vi.stubGlobal(
		"fetch",
		vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
			if (String(input).endsWith("/reader/suggest") && suggest)
				return suggest(
					JSON.parse(String(init?.body)),
					init?.signal as AbortSignal,
				);
			if (!String(input).endsWith("/reader/notes") || !notes)
				return fallback(input, init);
			const body = JSON.parse(String(init?.body));
			requests.push(body);
			const answer = await notes(body);
			const response =
				typeof answer === "function" ? answer(init ?? {}) : answer;
			return new Response(JSON.stringify(response.body ?? {}), {
				status: response.status ?? 200,
				headers: { "content-type": "application/json" },
			});
		}),
	);
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	render(
		<MemoryRouter initialEntries={[`/p/${id}/script`]}>
			<Providers queryClient={queryClient}>
				<ProjectProvider project={project(id)} role={role} userId="u1">
					<Harness editor={editor} focus={focus} />
				</ProjectProvider>
			</Providers>
		</MemoryRouter>,
	);
	return { id, editor, requests };
}
