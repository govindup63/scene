import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { mockFetch, signedIn } from "./helpers";
import { renderAt } from "./render";

function projects() {
	mockFetch({ ...signedIn, "GET /api/projects": { body: { projects: [] } } });
	renderAt("/");
	return screen.findByRole("heading", { name: "Projects" });
}

describe("shortcut sheet", () => {
	it("opens with ? and lists shortcuts grouped by Script, Desk, and General", async () => {
		await projects();
		const user = userEvent.setup();
		await user.keyboard("?");
		const sheet = await screen.findByRole("dialog", {
			name: "Keyboard shortcuts",
		});
		expect(
			within(sheet)
				.getAllByRole("heading", { level: 3 })
				.map((heading) => heading.textContent),
		).toEqual(["Script", "Desk", "General"]);
		const script = within(sheet).getByRole("region", { name: "Script" });
		expect(within(script).getByText("Scene heading")).toBeInTheDocument();
		expect(within(script).getByText("Bold")).toBeInTheDocument();
		const desk = within(sheet).getByRole("region", { name: "Desk" });
		for (const tool of ["Select", "Text", "Draw", "Arrow", "Character"])
			expect(within(desk).getByText(tool)).toBeInTheDocument();
		expect(
			within(desk).getByText("Resize the selected item"),
		).toBeInTheDocument();
		// Every shortcut is drawn as key caps.
		expect(sheet.querySelectorAll("kbd").length).toBeGreaterThan(20);

		await user.keyboard("{Escape}");
		await waitFor(() =>
			expect(
				screen.queryByRole("dialog", { name: "Keyboard shortcuts" }),
			).not.toBeInTheDocument(),
		);
	});

	it("types a question mark into a field instead of opening", async () => {
		await projects();
		const user = userEvent.setup();
		await user.click(
			await screen.findByRole("button", { name: "New project" }),
		);
		const name = await screen.findByLabelText("Name");
		await user.type(name, "Why?");
		expect(name).toHaveValue("Why?");
		expect(
			screen.queryByRole("dialog", { name: "Keyboard shortcuts" }),
		).not.toBeInTheDocument();
	});

	it("does not open while typing in editable text such as the script or a note", async () => {
		await projects();
		const editable = document.createElement("div");
		editable.setAttribute("contenteditable", "true");
		document.body.append(editable);
		fireEvent.keyDown(editable, { key: "?" });
		editable.remove();
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(
			screen.queryByRole("dialog", { name: "Keyboard shortcuts" }),
		).not.toBeInTheDocument();
	});

	it("opens from the account menu", async () => {
		await projects();
		const user = userEvent.setup();
		await user.click(screen.getByRole("button", { name: "Account: Asha" }));
		const menu = await screen.findByRole("menu");
		await user.click(
			within(menu).getByRole("menuitem", { name: /Keyboard shortcuts/ }),
		);
		expect(
			await screen.findByRole("dialog", { name: "Keyboard shortcuts" }),
		).toBeInTheDocument();
	});

	it("lists the Reader's key only when a model is connected", async () => {
		const reader = { connected: false, providerLabel: null, model: null };
		mockFetch({
			...signedIn,
			"GET /api/projects": { body: { projects: [] } },
			"GET /api/reader": () => ({
				body: { ...reader, transcription: false, images: true },
			}),
		});
		renderAt("/");
		await screen.findByRole("heading", { name: "Projects" });
		const user = userEvent.setup();
		await user.keyboard("?");
		let sheet = await screen.findByRole("dialog", {
			name: "Keyboard shortcuts",
		});
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(within(sheet).queryByText("Ask the Reader")).toBeNull();
		await user.keyboard("{Escape}");
		await waitFor(() =>
			expect(
				screen.queryByRole("dialog", { name: "Keyboard shortcuts" }),
			).not.toBeInTheDocument(),
		);

		reader.connected = true;
		await user.keyboard("?");
		sheet = await screen.findByRole("dialog", { name: "Keyboard shortcuts" });
		const script = within(sheet).getByRole("region", { name: "Script" });
		expect(
			await within(script).findByText("Ask the Reader"),
		).toBeInTheDocument();
	});
});
