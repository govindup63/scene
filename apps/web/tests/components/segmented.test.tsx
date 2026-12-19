import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it } from "vitest";
import { Segmented, SegmentedLinks } from "../../src/components/Segmented";

function Views() {
	const [value, setValue] = useState<"free" | "document">("free");
	return (
		<Segmented
			label="Board view"
			value={value}
			onValueChange={setValue}
			options={[
				{ value: "free", label: "Free" },
				{ value: "document", label: "Document" },
			]}
		/>
	);
}

describe("Segmented", () => {
	it("is a radio group with one checked option", async () => {
		render(<Views />);
		const group = screen.getByRole("radiogroup", { name: "Board view" });
		expect(within(group).getByRole("radio", { name: "Free" })).toBeChecked();
		await userEvent
			.setup()
			.click(within(group).getByRole("radio", { name: "Document" }));
		expect(
			within(group).getByRole("radio", { name: "Document" }),
		).toBeChecked();
		expect(
			within(group).getByRole("radio", { name: "Free" }),
		).not.toBeChecked();
	});

	it("draws the raised block under the selected option from the first render", () => {
		render(<Views />);
		const group = screen.getByRole("radiogroup", { name: "Board view" });
		const block = group.firstElementChild;
		expect(block).toHaveAttribute("aria-hidden");
		expect(block).toHaveClass("bg-raised");
		expect(block).not.toHaveClass("hidden");
	});

	it("moves with the arrow keys", async () => {
		render(<Views />);
		const user = userEvent.setup();
		await user.tab();
		expect(screen.getByRole("radio", { name: "Free" })).toHaveFocus();
		await user.keyboard("{ArrowRight}");
		expect(screen.getByRole("radio", { name: "Document" })).toBeChecked();
	});

	it("names icon-only options and shows the name in a tooltip", async () => {
		render(
			<Segmented
				label="Theme"
				value="dark"
				onValueChange={() => {}}
				options={[
					{ value: "light", label: "Light", icon: <svg /> },
					{
						value: "dark",
						label: "Dark",
						icon: <svg />,
						tooltip: "Dark theme",
					},
				]}
			/>,
		);
		expect(screen.getByRole("radio", { name: "Light" })).toBeInTheDocument();
		await userEvent.setup().tab();
		expect(await screen.findByRole("tooltip")).toHaveTextContent("Dark theme");
	});
});

describe("SegmentedLinks", () => {
	it("is real navigation: links that mark the current page", async () => {
		render(
			<MemoryRouter initialEntries={["/p/1/script"]}>
				<Routes>
					<Route
						path="/p/1/*"
						element={
							<SegmentedLinks
								label="View"
								items={[
									{ to: "/p/1/script", label: "Script" },
									{ to: "/p/1/desk", label: "Desk" },
								]}
							/>
						}
					/>
				</Routes>
			</MemoryRouter>,
		);
		const nav = screen.getByRole("navigation", { name: "View" });
		const script = within(nav).getByRole("link", { name: "Script" });
		expect(script).toHaveAttribute("aria-current", "page");
		await userEvent
			.setup()
			.click(within(nav).getByRole("link", { name: "Desk" }));
		expect(within(nav).getByRole("link", { name: "Desk" })).toHaveAttribute(
			"aria-current",
			"page",
		);
		expect(script).not.toHaveAttribute("aria-current");
	});
});
