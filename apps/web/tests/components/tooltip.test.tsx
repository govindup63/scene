import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Tooltip } from "../../src/components/Tooltip";

describe("Tooltip", () => {
	it("stays hidden until the trigger is focused", async () => {
		render(
			<Tooltip content="Export" shortcut="Mod-Shift-E">
				<button type="button">E</button>
			</Tooltip>,
		);
		expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
		await userEvent.setup().tab();
		const tooltip = await screen.findByRole("tooltip");
		expect(tooltip).toHaveTextContent("Export");
	});

	it("shows the shortcut as key caps", async () => {
		render(
			<Tooltip content="Italic" shortcut="Mod-I">
				<button type="button">I</button>
			</Tooltip>,
		);
		await userEvent.setup().tab();
		const tooltip = await screen.findByRole("tooltip");
		const caps = tooltip.querySelectorAll("kbd");
		expect([...caps].map((cap) => cap.textContent)).toEqual(["Ctrl", "I"]);
	});
});
