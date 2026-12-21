import type { AdminReaderSettings, ReaderModelInfo } from "@scene/shared";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { mockFetch } from "./helpers";
import { renderAt } from "./render";

const empty: AdminReaderSettings = {
	kind: null,
	baseUrl: null,
	model: null,
	keyLast4: null,
	transcriptionModel: null,
	monthlyTokenLimit: null,
	lastTest: null,
	scriptedAllowed: false,
	keyUnreadable: false,
};

const models: ReaderModelInfo[] = [
	...Array.from({ length: 300 }, (_, i) => ({
		id: `vendor/model-${i}`,
		name: `Vendor Model ${i}`,
		contextLength: 32000,
		acceptsImages: false,
		acceptsAudio: false,
	})),
	{
		id: "anthropic/claude-sonnet-5.5",
		name: "Claude Sonnet 5.5",
		contextLength: 200000,
		acceptsImages: true,
		acceptsAudio: false,
	},
	{
		id: "openai/whisper-large",
		name: "Whisper Large",
		contextLength: null,
		acceptsImages: false,
		acceptsAudio: true,
	},
];

const thisMonth = new Date().toISOString().slice(0, 7);

function adminPage(initial: AdminReaderSettings) {
	let settings = initial;
	const puts: unknown[] = [];
	const fetchMock = mockFetch({
		"GET /api/me": {
			body: {
				user: { id: "u1", name: "Asha", email: "a@example.com", isAdmin: true },
			},
		},
		"GET /api/admin/settings": {
			body: { signupMode: "open", maxUploadBytes: 52428800 },
		},
		"GET /api/admin/users": { body: { users: [] } },
		"GET /api/admin/reader": () => ({ body: settings }),
		"PUT /api/admin/reader": (init) => {
			const body = JSON.parse(String(init.body)) as {
				kind: AdminReaderSettings["kind"];
				apiKey?: string;
				model?: string;
				monthlyTokenLimit?: number | null;
				transcriptionModel?: string | null;
			};
			puts.push(body);
			settings = {
				...settings,
				kind: body.kind,
				keyLast4: body.apiKey ? body.apiKey.slice(-4) : settings.keyLast4,
				model: body.model ?? settings.model,
				transcriptionModel:
					body.transcriptionModel !== undefined
						? body.transcriptionModel
						: settings.transcriptionModel,
				monthlyTokenLimit:
					body.monthlyTokenLimit !== undefined
						? body.monthlyTokenLimit
						: settings.monthlyTokenLimit,
			};
			if (body.kind === null)
				settings = { ...empty, scriptedAllowed: settings.scriptedAllowed };
			return { body: settings };
		},
		"POST /api/admin/reader/test": {
			body: { ok: true, message: "The model answered." },
		},
		"GET /api/admin/reader/models": { body: { models } },
		"GET /api/admin/reader/usage": {
			body: {
				months: [
					{
						month: thisMonth,
						inputTokens: 120000,
						outputTokens: 3500,
						requests: 42,
					},
				],
			},
		},
	});
	renderAt("/admin");
	return { puts, fetchMock };
}

async function readerSection() {
	const section = await screen.findByRole("region", { name: "Reader" });
	await within(section).findByRole("group", { name: "Provider" });
	return section;
}

describe("the admin page's Reader section", () => {
	it("connects OpenRouter with a key that is never shown again", async () => {
		const { puts } = adminPage(empty);
		const section = await readerSection();
		const user = userEvent.setup();
		await user.click(
			within(section).getByRole("radio", { name: /OpenRouter/ }),
		);
		const key = within(section).getByLabelText("API key");
		expect(key).toHaveAttribute("type", "password");
		await user.type(key, "sk-or-TEST-NOT-A-REAL-KEY");
		await user.click(
			within(section).getByRole("button", { name: "Save connection" }),
		);
		await waitFor(() =>
			expect(puts).toContainEqual({
				kind: "openrouter",
				apiKey: "sk-or-TEST-NOT-A-REAL-KEY",
			}),
		);
		expect(
			await within(section).findByText(/Saved, ending -KEY/),
		).toBeInTheDocument();
		expect(within(section).getByLabelText("API key")).toHaveValue("");
		expect(document.body.innerHTML).not.toContain("NOT-A-REAL");
	});

	it("shows a saved key only by its last four characters", async () => {
		adminPage({
			...empty,
			kind: "openrouter",
			keyLast4: "4f2a",
			model: "anthropic/claude-sonnet-5.5",
		});
		const section = await readerSection();
		expect(
			await within(section).findByText(/Saved, ending 4f2a/),
		).toBeInTheDocument();
		expect(within(section).getByLabelText("API key")).toHaveValue("");
	});

	it("asks for an address for a model at your own address", async () => {
		const { puts } = adminPage(empty);
		const section = await readerSection();
		const user = userEvent.setup();
		await user.click(
			within(section).getByRole("radio", {
				name: /A model at your own address/,
			}),
		);
		await user.type(
			within(section).getByLabelText("Address"),
			"http://192.168.1.20:11434/v1",
		);
		await user.click(
			within(section).getByRole("button", { name: "Save connection" }),
		);
		await waitFor(() =>
			expect(puts).toContainEqual({
				kind: "openai_compatible",
				baseUrl: "http://192.168.1.20:11434/v1",
			}),
		);
	});

	it("finds a model among hundreds, saves it, and tests the connection", async () => {
		const { puts } = adminPage({
			...empty,
			kind: "openrouter",
			keyLast4: "4f2a",
		});
		const section = await readerSection();
		const user = userEvent.setup();
		const picker = await within(section).findByRole("radiogroup", {
			name: "Model",
		});
		expect(within(picker).getAllByRole("radio").length).toBeGreaterThan(300);
		await user.type(within(section).getByLabelText("Search models"), "sonnet");
		const found = within(picker).getAllByRole("radio");
		expect(found).toHaveLength(1);
		await user.click(found[0] as HTMLElement);
		expect(
			within(section).getByText(
				"Scene's quality targets are measured with a current Claude model. Smaller or local models may fall short of them.",
			),
		).toBeInTheDocument();
		await user.click(
			within(section).getByRole("button", { name: "Save model" }),
		);
		await waitFor(() =>
			expect(puts).toContainEqual({
				kind: "openrouter",
				model: "anthropic/claude-sonnet-5.5",
				transcriptionModel: null,
			}),
		);
		expect(
			await within(section).findByText("The model answered."),
		).toBeInTheDocument();
	});

	it("says beside the chosen model when it cannot read images", async () => {
		adminPage({
			...empty,
			kind: "openrouter",
			keyLast4: "4f2a",
			model: "vendor/model-1",
		});
		const section = await readerSection();
		const note =
			"This model cannot read images, so the Reader does not offer Describe on the Desk.";
		expect(await within(section).findByText(note)).toBeInTheDocument();
		const user = userEvent.setup();
		await user.type(within(section).getByLabelText("Search models"), "sonnet");
		await user.click(
			within(
				within(section).getByRole("radiogroup", { name: "Model" }),
			).getByRole("radio"),
		);
		expect(within(section).queryByText(note)).toBeNull();
	});

	it("says plainly when the saved key can no longer be read", async () => {
		adminPage({
			...empty,
			kind: "openrouter",
			keyLast4: "4f2a",
			model: "anthropic/claude-sonnet-5.5",
			keyUnreadable: true,
		});
		const section = await readerSection();
		expect(
			await within(section).findByText(
				"The saved key can no longer be read, because the instance secret (AUTH_SECRET) has changed. Enter the key again and save.",
			),
		).toBeInTheDocument();
		expect(within(section).queryByText(/Saved, ending 4f2a/)).toBeNull();
	});

	it("offers only models that take audio for transcription", async () => {
		adminPage({ ...empty, kind: "openrouter", keyLast4: "4f2a" });
		const section = await readerSection();
		const select = await within(section).findByLabelText(
			"Transcription model (optional)",
		);
		await waitFor(() =>
			expect(
				within(select)
					.getAllByRole("option")
					.map((o) => o.textContent),
			).toEqual(["None", "Whisper Large"]),
		);
	});

	it("tests the connection on request and says what happened", async () => {
		adminPage({
			...empty,
			kind: "openrouter",
			keyLast4: "4f2a",
			model: "anthropic/claude-sonnet-5.5",
		});
		const section = await readerSection();
		const user = userEvent.setup();
		await user.click(
			await within(section).findByRole("button", { name: "Test connection" }),
		);
		expect(
			await within(section).findByText("The model answered."),
		).toBeInTheDocument();
	});

	it("shows this month's use and sets the monthly limit", async () => {
		const { puts } = adminPage({
			...empty,
			kind: "openrouter",
			keyLast4: "4f2a",
			model: "anthropic/claude-sonnet-5.5",
		});
		const section = await readerSection();
		expect(
			await within(section).findByText(/123,500 tokens in 42 requests/),
		).toBeInTheDocument();
		const user = userEvent.setup();
		const limit = within(section).getByLabelText("Monthly limit (tokens)");
		await user.type(limit, "2000000");
		await user.click(
			within(section).getByRole("button", { name: "Save limit" }),
		);
		await waitFor(() =>
			expect(puts).toContainEqual({
				kind: "openrouter",
				monthlyTokenLimit: 2000000,
			}),
		);
	});

	it("shows the scripted model only when the server uses it", async () => {
		adminPage(empty);
		const section = await readerSection();
		expect(
			within(section).queryByRole("radio", { name: /Scripted/ }),
		).toBeNull();
	});

	it("offers the scripted model as a third choice when the server allows it", async () => {
		adminPage({ ...empty, scriptedAllowed: true });
		const section = await readerSection();
		expect(
			await within(section).findByRole("radio", {
				name: /Scripted \(for tests\)/,
			}),
		).not.toBeChecked();
	});

	it("lists the scripted model as a third choice when it is connected", async () => {
		adminPage({
			...empty,
			kind: "scripted",
			model: "scripted",
			scriptedAllowed: true,
		});
		const section = await readerSection();
		expect(
			await within(section).findByRole("radio", {
				name: /Scripted \(for tests\)/,
			}),
		).toBeChecked();
	});

	it("disconnects", async () => {
		const { puts } = adminPage({
			...empty,
			kind: "openrouter",
			keyLast4: "4f2a",
			model: "anthropic/claude-sonnet-5.5",
		});
		const section = await readerSection();
		const user = userEvent.setup();
		await user.click(
			await within(section).findByRole("button", { name: "Disconnect" }),
		);
		const confirm = await screen.findByRole("dialog", {
			name: "Disconnect the model?",
		});
		expect(puts).toHaveLength(0);
		await user.click(
			within(confirm).getByRole("button", { name: "Disconnect" }),
		);
		await waitFor(() => expect(puts).toContainEqual({ kind: null }));
	});
});
