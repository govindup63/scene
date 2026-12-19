import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button } from "../../src/components/Button";
import {
	Menu,
	MenuContent,
	MenuItem,
	MenuLabel,
	MenuSeparator,
	MenuTrigger,
} from "../../src/components/Menu";

function renderMenu(onDelete = vi.fn()) {
	render(
		<Menu>
			<MenuTrigger asChild>
				<Button>Project</Button>
			</MenuTrigger>
			<MenuContent>
				<MenuLabel>Monsoon</MenuLabel>
				<MenuItem>Rename…</MenuItem>
				<MenuSeparator />
				<MenuItem danger onSelect={onDelete}>
					Delete project…
				</MenuItem>
			</MenuContent>
		</Menu>,
	);
	return onDelete;
}

describe("Menu", () => {
	it("opens from its trigger as a raised menu", async () => {
		renderMenu();
		await userEvent
			.setup()
			.click(screen.getByRole("button", { name: "Project" }));
		const menu = await screen.findByRole("menu");
		expect(menu).toHaveClass("menu-content");
		expect(screen.getAllByRole("menuitem")).toHaveLength(2);
	});

	it("is complete from the keyboard and returns focus to the trigger", async () => {
		const onDelete = renderMenu();
		const user = userEvent.setup();
		const trigger = screen.getByRole("button", { name: "Project" });
		trigger.focus();
		await user.keyboard("{Enter}");
		await screen.findByRole("menu");
		await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
		expect(onDelete).toHaveBeenCalledTimes(1);
		expect(screen.queryByRole("menu")).not.toBeInTheDocument();
		expect(trigger).toHaveFocus();
	});

	it("marks a destructive item", async () => {
		renderMenu();
		await userEvent
			.setup()
			.click(screen.getByRole("button", { name: "Project" }));
		expect(
			await screen.findByRole("menuitem", { name: "Delete project…" }),
		).toHaveClass("menu-item-danger");
	});
});
