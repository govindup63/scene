import { describe, expect, it } from "vitest";
import { REVISION_COLORS } from "../src/components/revision";
import {
	colorValue,
	revisionName,
	revisionValue,
} from "../src/features/desk/colors";

describe("desk colours", () => {
	it("keeps every revision colour name as it is", () => {
		for (const { name } of REVISION_COLORS)
			expect(revisionName(name)).toBe(name);
	});

	it("shows each colour boards stored before the revision colours as the nearest one", () => {
		expect(revisionName("#1d1b18")).toBe("Ink");
		expect(revisionName("#8c3b2b")).toBe("Cherry");
		expect(revisionName("#2f5f8a")).toBe("Blue");
		expect(revisionName("#4d7a3a")).toBe("Green");
		expect(revisionName("#c08a1e")).toBe("Goldenrod");
	});

	it("reads old values whatever their case", () => {
		expect(revisionName("#2F5F8A")).toBe("Blue");
	});

	it("shows anything else as Ink", () => {
		expect(revisionName("currentColor")).toBe("Ink");
		expect(revisionName(undefined)).toBe("Ink");
		expect(revisionName(42)).toBe("Ink");
		expect(revisionName("purple")).toBe("Ink");
	});

	it("draws with the theme's own colour, so Ink is light on a dark board", () => {
		expect(revisionValue("Ink")).toBe("var(--color-rev-ink)");
		expect(revisionValue("Goldenrod")).toBe("var(--color-rev-goldenrod)");
		expect(colorValue("#1d1b18")).toBe("var(--color-rev-ink)");
		expect(colorValue("Pink")).toBe("var(--color-rev-pink)");
	});
});
