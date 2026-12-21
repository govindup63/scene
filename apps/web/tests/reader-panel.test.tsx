import { randomUUID } from "node:crypto";
import {
	act,
	fireEvent,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearPageState } from "../src/features/page/context";
import { mockFetch, signedIn } from "./helpers";
import {
	admin,
	boardBar,
	captured,
	connected,
	desk,
	notConnected,
	on,
	project,
	script,
} from "./reader-harness";
import { memoryStorage } from "./reader-helpers";
import { renderAt } from "./render";

beforeEach(() => {
	vi.stubGlobal("localStorage", memoryStorage());
});

describe("no model connected", () => {
	it("shows a member no Reader control at all, and Mod-J does nothing", async () => {
		desk({ role: "owner", reader: notConnected });
		await boardBar();
		await waitFor(() =>
			expect(screen.queryByRole("button", { name: /Reader/ })).toBeNull(),
		);
		const event = new KeyboardEvent("keydown", {
			key: "j",
			code: "KeyJ",
			metaKey: true,
			ctrlKey: true,
			bubbles: true,
			cancelable: true,
		});
		document.dispatchEvent(event);
		expect(event.defaultPrevented).toBe(false);
		expect(screen.queryByRole("complementary", { name: "Reader" })).toBeNull();
	});

	it("shows no control when the Reader's state cannot be read", async () => {
		const id = `p-${randomUUID()}`;
		mockFetch({
			...signedIn,
			[`GET /api/projects/${id}`]: {
				body: { project: project(id), role: "owner" },
			},
			[`GET /api/projects/${id}/boards`]: {
				body: { boards: [{ id: "b1", name: "Desk", position: 0 }] },
			},
		});
		renderAt(`/p/${id}/desk/b1`);
		await boardBar();
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(screen.queryByRole("button", { name: /Reader/ })).toBeNull();
	});

	it("gives an admin a button whose popover points to the admin page", async () => {
		desk({ reader: notConnected, me: admin });
		const user = userEvent.setup();
		await user.click(await screen.findByRole("button", { name: "Reader" }));
		const popover = await screen.findByRole("dialog");
		expect(popover).toHaveTextContent(/No model is connected/);
		expect(
			within(popover).getByRole("link", { name: /admin page/i }),
		).toHaveAttribute("href", "/admin#reader");
	});
});

describe("connected, off for this project", () => {
	it("tells the owner where the text would go and turns the Reader on", async () => {
		let state = connected;
		const put = vi.fn((init: RequestInit) => {
			expect(JSON.parse(String(init.body))).toEqual({ enabled: true });
			state = on;
			return { body: on };
		});
		desk({
			reader: () => state,
			extra: (id) => ({ [`PUT /api/projects/${id}/reader`]: put }),
		});
		const user = userEvent.setup();
		await user.click(await screen.findByRole("button", { name: "Reader" }));
		const panel = await screen.findByRole("complementary", { name: "Reader" });
		expect(panel).toHaveTextContent(
			"Turning the Reader on sends this project's script and board text to OpenRouter, which passes it to the provider of the model you chose.",
		);
		await user.click(
			within(panel).getByRole("button", {
				name: "Turn on the Reader for this project",
			}),
		);
		expect(put).toHaveBeenCalledTimes(1);
		expect(
			await within(panel).findByPlaceholderText("Ask about your script"),
		).toBeInTheDocument();
	});

	it.each(["editor", "viewer"] as const)(
		"tells an %s the owner has not turned it on",
		async (role) => {
			desk({ role, reader: connected });
			const user = userEvent.setup();
			await user.click(await screen.findByRole("button", { name: "Reader" }));
			const panel = await screen.findByRole("complementary", {
				name: "Reader",
			});
			expect(
				await within(panel).findByText(
					"The owner has not turned the Reader on.",
				),
			).toBeInTheDocument();
			expect(
				within(panel).queryByRole("button", { name: /Turn on/ }),
			).toBeNull();
			expect(
				within(panel).queryByPlaceholderText("Ask about your script"),
			).toBeNull();
		},
	);
});

describe("on", () => {
	it("names the provider and model in the header menu, with Turn off for owners", async () => {
		desk({ reader: on });
		const user = userEvent.setup();
		await user.click(await screen.findByRole("button", { name: "Reader" }));
		const panel = await screen.findByRole("complementary", { name: "Reader" });
		await user.click(
			await within(panel).findByRole("button", { name: "Reader options" }),
		);
		const menu = await screen.findByRole("menu");
		expect(menu).toHaveTextContent("anthropic/claude-sonnet-5.5");
		expect(menu).toHaveTextContent("OpenRouter");
		expect(
			within(menu).getByRole("menuitem", { name: "Turn off" }),
		).toBeInTheDocument();
	});

	it("shows an editor the model but no Turn off", async () => {
		desk({ role: "editor", reader: on });
		const user = userEvent.setup();
		await user.click(await screen.findByRole("button", { name: "Reader" }));
		const panel = await screen.findByRole("complementary", { name: "Reader" });
		await user.click(
			await within(panel).findByRole("button", { name: "Reader options" }),
		);
		const menu = await screen.findByRole("menu");
		expect(menu).toHaveTextContent("anthropic/claude-sonnet-5.5");
		expect(
			within(menu).queryByRole("menuitem", { name: "Turn off" }),
		).toBeNull();
	});

	it("lets a viewer read but not ask", async () => {
		desk({ role: "viewer", reader: { ...on, canUse: false } });
		const user = userEvent.setup();
		await user.click(await screen.findByRole("button", { name: "Reader" }));
		const panel = await screen.findByRole("complementary", { name: "Reader" });
		expect(
			await within(panel).findByText(
				"Only editors and owners can ask the Reader.",
			),
		).toBeInTheDocument();
		expect(
			within(panel).queryByPlaceholderText("Ask about your script"),
		).toBeNull();
	});

	it("says on the Desk how many notes are open on the script, with a way to them", async () => {
		const { id } = desk({
			reader: on,
			extra: (projectId) => ({
				[`GET /api/projects/${projectId}/reader/notes`]: {
					body: { open: 2 },
				},
			}),
		});
		const user = userEvent.setup();
		await user.click(await screen.findByRole("button", { name: "Reader" }));
		const panel = await screen.findByRole("complementary", { name: "Reader" });
		expect(
			await within(panel).findByText("2 open notes on the script."),
		).toBeInTheDocument();
		await user.click(within(panel).getByRole("link", { name: "Show notes" }));
		// The Script opens with its panel on the Reader tab, where the notes are.
		expect(localStorage.getItem(`scene:page:panel-tab:${id}`)).toBe("reader");
		expect(localStorage.getItem(`scene:page:margin:${id}`)).toBe("open");
	});

	it("says nothing about notes on the Desk when none are open", async () => {
		desk({
			reader: on,
			extra: (projectId) => ({
				[`GET /api/projects/${projectId}/reader/notes`]: {
					body: { open: 0 },
				},
			}),
		});
		const user = userEvent.setup();
		await user.click(await screen.findByRole("button", { name: "Reader" }));
		const panel = await screen.findByRole("complementary", { name: "Reader" });
		await within(panel).findByPlaceholderText("Ask about your script");
		expect(within(panel).queryByText(/open note/)).toBeNull();
	});

	it("remembers the panel open on the Desk for this project", async () => {
		const { id } = desk({ reader: on });
		const user = userEvent.setup();
		await user.click(await screen.findByRole("button", { name: "Reader" }));
		expect(
			await screen.findByRole("complementary", { name: "Reader" }),
		).toBeInTheDocument();
		expect(localStorage.getItem(`scene:desk:reader:${id}`)).toBe("open");
		expect(screen.getByRole("button", { name: "Reader" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
	});
});

afterEach(() => {
	captured.context = null;
	clearPageState();
});

describe("the Script's right-hand panel", () => {
	it("keeps the margin as it was when no model is connected: no tabs, no Reader button", async () => {
		script({ reader: () => notConnected });
		await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
		await new Promise((resolve) => setTimeout(resolve, 50));
		expect(screen.queryByRole("button", { name: "Reader" })).toBeNull();
		fireEvent.keyDown(document, { key: "\\", ctrlKey: true, metaKey: true });
		const panel = await screen.findByRole("complementary", { name: "Margin" });
		expect(
			within(panel).getByRole("heading", { name: "In this scene" }),
		).toBeInTheDocument();
		expect(within(panel).queryByRole("radiogroup")).toBeNull();
	});

	it("has Scene and Reader tabs once a model is connected, and the glasses open the Reader tab", async () => {
		const { id } = script({ reader: () => on });
		const user = userEvent.setup();
		await user.click(await screen.findByRole("button", { name: "Reader" }));
		const panel = await screen.findByRole("complementary", { name: "Margin" });
		const tabs = within(panel).getByRole("radiogroup", { name: "Panel" });
		expect(within(tabs).getByRole("radio", { name: "Reader" })).toBeChecked();
		expect(
			await within(panel).findByPlaceholderText("Ask about your script"),
		).toHaveFocus();
		await user.click(within(tabs).getByRole("radio", { name: "Scene" }));
		expect(
			await within(panel).findByText("Nobody speaks in this scene yet."),
		).toBeInTheDocument();
		expect(localStorage.getItem(`scene:page:panel-tab:${id}`)).toBe("scene");
	});

	it("updates when the owner turns the Reader on elsewhere", async () => {
		let state = connected;
		const { id, fetchMock } = script({ role: "editor", reader: () => state });
		const user = userEvent.setup();
		await user.click(await screen.findByRole("button", { name: "Reader" }));
		expect(
			await screen.findByText("The owner has not turned the Reader on."),
		).toBeInTheDocument();
		state = on;
		await act(async () =>
			captured.context?.handleMessage({ type: "reader-changed" }),
		);
		expect(
			await screen.findByPlaceholderText("Ask about your script"),
		).toBeInTheDocument();
		const reads = fetchMock.mock.calls.filter(
			([path]) => String(path) === `/api/projects/${id}/reader`,
		);
		expect(reads.length).toBeGreaterThanOrEqual(2);
	});

	it("opens the field at the bottom of the window in focus mode, and Escape gives the script back", async () => {
		script({ reader: () => on, focus: true });
		await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalled());
		const editable = document.createElement("div");
		editable.tabIndex = 0;
		document.body.append(editable);
		await waitFor(() => {
			fireEvent.keyDown(document, {
				key: "j",
				code: "KeyJ",
				ctrlKey: true,
				metaKey: true,
			});
			expect(
				screen.getByRole("dialog", { name: "Ask the Reader" }),
			).toBeInTheDocument();
		});
		const field = screen.getByPlaceholderText("Ask about your script");
		await waitFor(() => expect(field).toHaveFocus());
		expect(screen.queryByRole("complementary")).toBeNull();
		fireEvent.keyDown(field, { key: "Escape" });
		expect(screen.queryByRole("dialog", { name: "Ask the Reader" })).toBeNull();
		editable.remove();
	});
});
