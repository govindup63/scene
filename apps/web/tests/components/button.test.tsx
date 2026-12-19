import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button, buttonClass } from "../../src/components/Button";

describe("Button", () => {
	it("is a plain button by default, so it never submits a form by accident", () => {
		render(<Button>Save</Button>);
		const button = screen.getByRole("button", { name: "Save" });
		expect(button).toHaveAttribute("type", "button");
		expect(button).toHaveClass("btn", "btn-secondary");
	});

	it("takes a variant and a size", () => {
		render(
			<Button variant="primary" size="sm">
				Create
			</Button>,
		);
		expect(screen.getByRole("button", { name: "Create" })).toHaveClass(
			"btn",
			"btn-primary",
			"btn-sm",
		);
	});

	it("puts an icon before the label and hides it from assistive technology", () => {
		render(<Button icon={<svg data-testid="icon" />}>Share</Button>);
		const icon = screen.getByTestId("icon");
		expect(icon.closest("[aria-hidden]")).not.toBeNull();
		expect(screen.getByRole("button", { name: "Share" })).toBeInTheDocument();
	});

	it("does nothing when disabled", async () => {
		const onClick = vi.fn();
		render(
			<Button disabled onClick={onClick}>
				Delete
			</Button>,
		);
		await userEvent
			.setup()
			.click(screen.getByRole("button", { name: "Delete" }));
		expect(onClick).not.toHaveBeenCalled();
	});

	it("gives links the same look through buttonClass", () => {
		expect(buttonClass({ variant: "ghost", size: "sm", iconOnly: true })).toBe(
			"btn btn-ghost btn-sm btn-icon",
		);
	});
});
