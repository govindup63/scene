import { QueryClient } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import {
	completionState,
	setExtraCharacterNames,
	useExtraCharacterNames,
} from "../src/features/page/completion";
import { ProjectProvider } from "../src/features/projects/ProjectContext";
import { Providers } from "../src/providers";
import { mockFetch } from "./helpers";
import { el, makeEditor, type } from "./page-helpers";

const project = {
	id: "p1",
	name: "Monsoon",
	format: "film" as const,
	createdAt: "",
	updatedAt: "",
};

const EDITOR = "editor" as const;

function wrapper({ children }: { children: ReactNode }) {
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	return (
		<MemoryRouter>
			<Providers queryClient={queryClient}>
				<ProjectProvider project={project} role={EDITOR} userId="u1">
					{children}
				</ProjectProvider>
			</Providers>
		</MemoryRouter>
	);
}

describe("project characters in completion", () => {
	it("returns the project's characters as cue names", async () => {
		mockFetch({
			"GET /api/projects/p1/characters": {
				body: {
					characters: [
						{ id: "c1", name: "Arjun", boardId: "b1" },
						{ id: "c2", name: "meera  das", boardId: null },
					],
				},
			},
		});
		const { result } = renderHook(() => useExtraCharacterNames(), { wrapper });
		await waitFor(() => expect(result.current).toEqual(["ARJUN", "MEERA DAS"]));
	});

	it("offers ARJUN for a cue starting AR even though he has never spoken", () => {
		const editor = makeEditor([
			el("scene_heading", "INT. KITCHEN - NIGHT"),
			el("character", ""),
		]);
		setExtraCharacterNames(editor, ["ARJUN"]);
		type(editor, "AR");
		expect(completionState(editor.state)?.items).toEqual(["ARJUN"]);
	});
});
