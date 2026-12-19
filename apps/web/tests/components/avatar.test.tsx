import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Avatar, initials, revisionColor } from "../../src/components/Avatar";
import { REVISION_COLORS } from "../../src/components/revision";

describe("Avatar", () => {
	it("shows initials and is named by the full name", () => {
		render(<Avatar id="u1" name="Meera Nair" />);
		const avatar = screen.getByRole("img", { name: "Meera Nair" });
		expect(avatar).toHaveTextContent("MN");
	});

	it("takes initials from the first and last word", () => {
		expect(initials("Arjun")).toBe("A");
		expect(initials("ana maria de souza")).toBe("AS");
		expect(initials("  ")).toBe("?");
	});

	it("gives a person the same revision colour every time", () => {
		const colour = revisionColor("user-42");
		expect(revisionColor("user-42")).toBe(colour);
		expect(REVISION_COLORS.map((c) => c.value)).toContain(colour);
		expect(colour).not.toBe("var(--color-rev-ink)");
	});
});
