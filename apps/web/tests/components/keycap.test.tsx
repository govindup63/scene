import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { KeyCap, Shortcut, shortcutKeys } from "../../src/components/KeyCap";

describe("KeyCap", () => {
	it("is a kbd element", () => {
		render(<KeyCap>Esc</KeyCap>);
		expect(screen.getByText("Esc").tagName).toBe("KBD");
	});

	it("splits a shortcut into keys, naming the platform's modifier", () => {
		expect(shortcutKeys("Mod-Shift-b", false)).toEqual(["Ctrl", "Shift", "B"]);
		expect(shortcutKeys("Mod-Shift-b", true)).toEqual(["⌘", "⇧", "B"]);
		expect(shortcutKeys("Alt-1", true)).toEqual(["⌥", "1"]);
		expect(shortcutKeys("v", false)).toEqual(["V"]);
		expect(shortcutKeys("Escape", false)).toEqual(["Esc"]);
	});

	it("renders one cap per key", () => {
		const { container } = render(<Shortcut keys="Mod-Alt-m" />);
		expect(
			[...container.querySelectorAll("kbd")].map((kbd) => kbd.textContent),
		).toEqual(["Ctrl", "Alt", "M"]);
	});
});
