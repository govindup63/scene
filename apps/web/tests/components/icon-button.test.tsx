import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { IconButton } from "../../src/components/IconButton";

describe("IconButton", () => {
	it("is named by its label and square", () => {
		render(<IconButton label="Bold" icon={<svg />} />);
		const button = screen.getByRole("button", { name: "Bold" });
		expect(button).toHaveClass("btn", "btn-ghost", "btn-icon");
	});

	it("shows its name and shortcut in a tooltip on keyboard focus", async () => {
		render(<IconButton label="Bold" shortcut="Mod-B" icon={<svg />} />);
		await userEvent.setup().tab();
		const tooltip = await screen.findByRole("tooltip");
		expect(tooltip).toHaveTextContent("Bold");
		expect(tooltip.textContent).toMatch(/B$/);
	});

	it("passes clicks and other button props through", async () => {
		const onClick = vi.fn();
		render(
			<IconButton
				label="Margin"
				icon={<svg />}
				aria-pressed={true}
				onClick={onClick}
			/>,
		);
		const button = screen.getByRole("button", { name: "Margin" });
		expect(button).toHaveAttribute("aria-pressed", "true");
		await userEvent.setup().click(button);
		expect(onClick).toHaveBeenCalledTimes(1);
	});
});
