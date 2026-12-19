import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Button } from "../../src/components/Button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "../../src/components/Popover";

describe("Popover", () => {
	it("opens on the raised layer and returns focus to its trigger on Escape", async () => {
		render(
			<Popover>
				<PopoverTrigger asChild>
					<Button>Zoom</Button>
				</PopoverTrigger>
				<PopoverContent aria-label="Zoom">
					<Button>Fit</Button>
				</PopoverContent>
			</Popover>,
		);
		const user = userEvent.setup();
		const trigger = screen.getByRole("button", { name: "Zoom" });
		await user.click(trigger);
		const content = await screen.findByRole("dialog", { name: "Zoom" });
		expect(content).toHaveClass("layer-raised", "z-menu");
		await user.keyboard("{Escape}");
		expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
		expect(trigger).toHaveFocus();
	});
});
