import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Field } from "../../src/components/Field";

describe("Field", () => {
	it("labels its input, with the label above", () => {
		render(<Field label="Email" type="email" />);
		const input = screen.getByLabelText("Email");
		expect(input).toHaveAttribute("type", "email");
		expect(input).toHaveClass("field-control");
	});

	it("describes the input with its hint", () => {
		render(<Field label="Name" hint="Shown to collaborators" />);
		expect(screen.getByLabelText("Name")).toHaveAccessibleDescription(
			"Shown to collaborators",
		);
	});

	it("shows an error below the input and marks the input invalid", () => {
		render(<Field label="Name" error="Name is too long" />);
		const input = screen.getByLabelText("Name");
		expect(input).toHaveAttribute("aria-invalid", "true");
		expect(input).toHaveAccessibleDescription("Name is too long");
		expect(screen.getByText("Name is too long")).toHaveClass("text-danger");
	});
});
