import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ReactNode, useState } from "react";
import { describe, expect, it } from "vitest";
import { Button } from "../../src/components/Button";
import { Dialog } from "../../src/components/Dialog";
import { Field } from "../../src/components/Field";
import {
	Menu,
	MenuContent,
	MenuItem,
	MenuTrigger,
} from "../../src/components/Menu";

function Harness({ withMenu = false }: { withMenu?: boolean }) {
	const [open, setOpen] = useState(false);
	return (
		<>
			<Button onClick={() => setOpen(true)}>Open</Button>
			<Dialog
				open={open}
				onOpenChange={setOpen}
				title="Replace the script?"
				description="This replaces everything."
			>
				<p>Body</p>
				{withMenu ? (
					<Menu>
						<MenuTrigger asChild>
							<Button>Role</Button>
						</MenuTrigger>
						<MenuContent>
							<MenuItem>Editor</MenuItem>
						</MenuContent>
					</Menu>
				) : null}
			</Dialog>
		</>
	);
}

function Opens({ children }: { children: ReactNode }) {
	const [open, setOpen] = useState(false);
	return (
		<>
			<Button onClick={() => setOpen(true)}>Open</Button>
			<Dialog open={open} onOpenChange={setOpen} title="Something">
				{children}
			</Dialog>
		</>
	);
}

describe("Dialog", () => {
	it("is named by its title and described by its description", async () => {
		render(<Harness />);
		await userEvent.setup().click(screen.getByRole("button", { name: "Open" }));
		const dialog = await screen.findByRole("dialog", {
			name: "Replace the script?",
		});
		expect(dialog).toHaveAccessibleDescription("This replaces everything.");
	});

	it("sits on the dialog layer, with the overlay depth", async () => {
		render(<Harness />);
		await userEvent.setup().click(screen.getByRole("button", { name: "Open" }));
		const dialog = await screen.findByRole("dialog");
		expect(dialog).toHaveClass("z-dialog", "shadow-overlay", "rounded-dialog");
	});

	it("closes with its Close button and gives focus back to the trigger", async () => {
		render(<Harness />);
		const user = userEvent.setup();
		const trigger = screen.getByRole("button", { name: "Open" });
		await user.click(trigger);
		await user.click(await screen.findByRole("button", { name: "Close" }));
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		await waitFor(() => expect(trigger).toHaveFocus());
	});

	it("closes with Escape", async () => {
		render(<Harness />);
		const user = userEvent.setup();
		await user.click(screen.getByRole("button", { name: "Open" }));
		await screen.findByRole("dialog");
		await user.keyboard("{Escape}");
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
	});

	it("puts focus in its first field on opening, and shows no tooltip", async () => {
		render(
			<Opens>
				<Field label="Name" />
				<Button variant="primary">Create</Button>
			</Opens>,
		);
		await userEvent.setup().click(screen.getByRole("button", { name: "Open" }));
		await waitFor(() => expect(screen.getByLabelText("Name")).toHaveFocus());
		await new Promise((resolve) => setTimeout(resolve, 500));
		expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
	});

	it("puts focus on the chosen option of a radio group, not the first one", async () => {
		render(
			<Opens>
				<label>
					<input type="radio" name="format" value="film" /> Film
				</label>
				<label>
					<input type="radio" name="format" value="tv" defaultChecked /> TV
				</label>
			</Opens>,
		);
		await userEvent.setup().click(screen.getByRole("button", { name: "Open" }));
		await waitFor(() => expect(screen.getByLabelText("TV")).toHaveFocus());
	});

	it("puts focus on the primary action when there is no field", async () => {
		render(
			<Opens>
				<Button>Cancel</Button>
				<Button variant="primary">Replace</Button>
			</Opens>,
		);
		await userEvent.setup().click(screen.getByRole("button", { name: "Open" }));
		await waitFor(() =>
			expect(screen.getByRole("button", { name: "Replace" })).toHaveFocus(),
		);
	});

	it("puts focus on itself, not the Close button, when there is neither", async () => {
		render(
			<Opens>
				<p>Only words.</p>
			</Opens>,
		);
		await userEvent.setup().click(screen.getByRole("button", { name: "Open" }));
		const dialog = await screen.findByRole("dialog");
		await waitFor(() => expect(dialog).toHaveFocus());
		await new Promise((resolve) => setTimeout(resolve, 500));
		expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
	});

	it("gives focus back to the trigger even when a field inside took focus itself", async () => {
		render(
			<Opens>
				{/* biome-ignore lint/a11y/noAutofocus: the case under test */}
				<input aria-label="Board name" autoFocus />
			</Opens>,
		);
		const user = userEvent.setup();
		const trigger = screen.getByRole("button", { name: "Open" });
		await user.click(trigger);
		await waitFor(() =>
			expect(screen.getByLabelText("Board name")).toHaveFocus(),
		);
		await user.keyboard("{Escape}");
		await waitFor(() => expect(trigger).toHaveFocus());
	});

	it("keeps a menu opened inside it within the dialog, so the menu is not drawn under it", async () => {
		render(<Harness withMenu />);
		const user = userEvent.setup();
		await user.click(screen.getByRole("button", { name: "Open" }));
		const dialog = await screen.findByRole("dialog");
		await user.click(screen.getByRole("button", { name: "Role" }));
		const menu = await screen.findByRole("menu");
		expect(dialog.contains(menu)).toBe(true);
	});
});
