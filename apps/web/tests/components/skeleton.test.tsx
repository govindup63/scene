import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Skeleton } from "../../src/components/Skeleton";

describe("Skeleton", () => {
	it("is a still block hidden from assistive technology", () => {
		const { container } = render(<Skeleton className="h-4 w-32" />);
		const block = container.firstElementChild;
		expect(block).toHaveAttribute("aria-hidden", "true");
		expect(block).toHaveClass("h-4", "w-32");
		expect(block?.className).not.toMatch(/animate/);
	});
});
