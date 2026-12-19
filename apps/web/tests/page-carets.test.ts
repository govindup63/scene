import { describe, expect, it } from "vitest";
import { revisionColor } from "../src/components/Avatar";
import { REVISION_COLORS } from "../src/components/revision";
import { renderCaret, renderSelection } from "../src/features/page/carets";

// Ids that land on each person colour, found by trying.
function idFor(value: string): string {
	for (let i = 0; i < 1000; i++)
		if (revisionColor(`u${i}`) === value) return `u${i}`;
	throw new Error(`no id for ${value}`);
}

describe("collaborator carets", () => {
	it("draw a person's caret and name in the colour their avatar has", () => {
		const caret = renderCaret({
			id: "u1",
			name: "Ravi Menon",
			color: "#000000",
		});
		const label = caret.querySelector(".collaboration-carets__label");
		expect(caret).toHaveClass("collaboration-carets__caret");
		expect(caret.style.borderColor).toBe(revisionColor("u1"));
		expect(label?.textContent).toBe("Ravi Menon");
		expect((label as HTMLElement).style.backgroundColor).toBe(
			revisionColor("u1"),
		);
	});

	it("put dark text on the light paper colours, and light text on the deep ones", () => {
		const dark = ["Pink", "Yellow", "Goldenrod", "Salmon"];
		for (const color of REVISION_COLORS.filter((c) => c.name !== "Ink")) {
			const caret = renderCaret({ id: idFor(color.value), name: "A" });
			const label = caret.querySelector(".collaboration-carets__label");
			expect(label?.getAttribute("data-text"), color.name).toBe(
				dark.includes(color.name) ? "ink" : "on-ink",
			);
		}
	});

	it("tint a person's selection with their colour", () => {
		expect(renderSelection({ id: "u1", name: "Ravi" }).style).toContain(
			revisionColor("u1"),
		);
	});
});
