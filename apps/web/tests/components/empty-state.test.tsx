import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "../../src/components/Button";
import { EmptyState } from "../../src/components/EmptyState";

describe("EmptyState", () => {
	it("says what the place is for and offers one action", () => {
		render(
			<EmptyState action={<Button variant="primary">New project</Button>}>
				Your projects will be listed here.
			</EmptyState>,
		);
		expect(
			screen.getByText("Your projects will be listed here."),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "New project" }),
		).toBeInTheDocument();
	});
});
