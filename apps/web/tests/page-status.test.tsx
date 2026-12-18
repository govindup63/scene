import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ConnectionNotice, SaveStatus } from "../src/features/page/status";

describe("SaveStatus", () => {
	it.each([
		["saved", "Saved"],
		["saving", "Saving…"],
		["offline", "Offline (changes kept on this device)"],
		["connecting", "Connecting…"],
		["denied", "Not syncing"],
	] as const)("shows %s as %s", (status, label) => {
		render(<SaveStatus status={status} />);
		expect(screen.getByRole("status")).toHaveTextContent(label);
	});
});

describe("ConnectionNotice", () => {
	it("shows an offline banner", () => {
		render(
			<ConnectionNotice
				status="offline"
				deniedReason={null}
				onDownload={() => {}}
			/>,
		);
		expect(screen.getByRole("alert")).toHaveTextContent(
			/You are offline\. Keep writing/,
		);
	});

	it("says why syncing stopped and offers the local copy", () => {
		const onDownload = vi.fn();
		render(
			<ConnectionNotice
				status="denied"
				deniedReason="You are no longer a member of this project."
				onDownload={onDownload}
			/>,
		);
		expect(screen.getByRole("alert")).toHaveTextContent(
			"You are no longer a member of this project.",
		);
		fireEvent.click(
			screen.getByRole("button", { name: "Download my copy (Fountain)" }),
		);
		expect(onDownload).toHaveBeenCalled();
	});

	it("shows nothing while saved", () => {
		const { container } = render(
			<ConnectionNotice
				status="saved"
				deniedReason={null}
				onDownload={() => {}}
			/>,
		);
		expect(container).toBeEmptyDOMElement();
	});
});
