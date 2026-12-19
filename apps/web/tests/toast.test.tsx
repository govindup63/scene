import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { ToastProvider, useToast } from "../src/components/toast";

function Trigger({
	message,
	tone,
}: {
	message: string;
	tone?: "success" | "error";
}) {
	const toast = useToast();
	return (
		<button type="button" onClick={() => toast(message, tone)}>
			Show
		</button>
	);
}

function show(message: string, tone?: "success" | "error") {
	render(
		<ToastProvider>
			<Trigger message={message} tone={tone} />
		</ToastProvider>,
	);
	return userEvent.setup();
}

function toastFor(text: string) {
	const element = screen
		.getAllByText(text)
		.map((node) => node.closest("li"))
		.find(Boolean);
	if (!element) throw new Error(`no toast for ${text}`);
	return element;
}

describe("toasts", () => {
	it("are announced to screen readers", async () => {
		const user = show("Project saved.", "success");
		await user.click(screen.getByRole("button", { name: "Show" }));
		await waitFor(() =>
			expect(
				screen
					.getAllByRole("status")
					.some((node) => node.textContent?.includes("Project saved.")),
			).toBe(true),
		);
	});

	it("mark success and errors with an icon, and plain notices with none", async () => {
		const user = show("Could not sign out.", "error");
		await user.click(screen.getByRole("button", { name: "Show" }));
		const error = await waitFor(() => toastFor("Could not sign out."));
		expect(error).toHaveAttribute("data-tone", "error");
		expect(error.querySelector("svg.lucide-circle-alert")).not.toBeNull();
	});

	it("use a check for success", async () => {
		const user = show("Settings saved.", "success");
		await user.click(screen.getByRole("button", { name: "Show" }));
		const success = await waitFor(() => toastFor("Settings saved."));
		expect(success).toHaveAttribute("data-tone", "success");
		expect(success.querySelector("svg.lucide-circle-check")).not.toBeNull();
	});

	it("have a close button", async () => {
		const user = show("Imported Monsoon.");
		await user.click(screen.getByRole("button", { name: "Show" }));
		const notice = await waitFor(() => toastFor("Imported Monsoon."));
		expect(notice).toHaveAttribute("data-tone", "info");
		expect(notice.querySelectorAll("svg")).toHaveLength(1);
		await user.click(screen.getByRole("button", { name: "Dismiss" }));
		await waitFor(() =>
			expect(screen.queryByText("Imported Monsoon.")).not.toBeInTheDocument(),
		);
	});
});
