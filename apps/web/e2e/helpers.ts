import { randomUUID } from "node:crypto";
import {
	type APIResponse,
	type Browser,
	type BrowserContext,
	expect,
	type Page,
} from "@playwright/test";

export const BASE_URL = process.env.SCENE_E2E_URL ?? "";

// Generated once per run by playwright.config.ts.
export function password(): string {
	const value = process.env.SCENE_E2E_PASSWORD;
	if (!value) throw new Error("SCENE_E2E_PASSWORD is not set");
	return value;
}

export const ADMIN_EMAIL = "admin@scene.test";

export interface Person {
	name: string;
	email: string;
	context: BrowserContext;
	page: Page;
}

export function uniqueEmail(name: string): string {
	return `${name.toLowerCase()}-${randomUUID().slice(0, 8)}@scene.test`;
}

async function newContext(browser: Browser): Promise<BrowserContext> {
	return browser.newContext({ baseURL: BASE_URL });
}

export function send(
	context: BrowserContext,
	method: string,
	path: string,
	data?: unknown,
	headers: Record<string, string> = {},
): Promise<APIResponse> {
	return context.request.fetch(path, {
		method,
		headers: { origin: BASE_URL, ...headers },
		data,
	});
}

async function readJson<T>(response: APIResponse, status: number): Promise<T> {
	expect(response.status(), await response.text()).toBe(status);
	return (await response.json()) as T;
}

// A person with their own browser context (their own cookies), signed up through the API.
export async function signUp(
	browser: Browser,
	name: string,
	{ invite }: { invite?: string } = {},
): Promise<Person> {
	const context = await newContext(browser);
	const email = uniqueEmail(name);
	const response = await send(
		context,
		"POST",
		"/api/auth/sign-up/email",
		{ name, email, password: password() },
		invite ? { "x-scene-invite": invite } : {},
	);
	await readJson(response, 200);
	return { name, email, context, page: await context.newPage() };
}

export async function signIn(
	browser: Browser,
	name: string,
	email: string,
): Promise<Person> {
	const context = await newContext(browser);
	const response = await send(context, "POST", "/api/auth/sign-in/email", {
		email,
		password: password(),
	});
	await readJson(response, 200);
	return { name, email, context, page: await context.newPage() };
}

export function signInAdmin(browser: Browser): Promise<Person> {
	return signIn(browser, "Admin", ADMIN_EMAIL);
}

export async function createProject(
	person: Person,
	name: string,
	format = "film",
): Promise<string> {
	const body = await readJson<{ project: { id: string } }>(
		await send(person.context, "POST", "/api/projects", { name, format }),
		201,
	);
	return body.project.id;
}

export async function inviteToken(
	owner: Person,
	projectId: string,
	role: "editor" | "viewer",
	email?: string,
): Promise<string> {
	const body = await readJson<{ url: string }>(
		await send(
			owner.context,
			"POST",
			`/api/projects/${projectId}/invitations`,
			email ? { role, email } : { role },
		),
		201,
	);
	return body.url.split("/").pop() ?? "";
}

export async function addMember(
	owner: Person,
	projectId: string,
	person: Person,
	role: "editor" | "viewer",
): Promise<void> {
	const token = await inviteToken(owner, projectId, role);
	await readJson(
		await send(person.context, "POST", `/api/invitations/${token}/accept`),
		200,
	);
}

export async function boards(
	person: Person,
	projectId: string,
): Promise<{ id: string; name: string }[]> {
	const body = await readJson<{ boards: { id: string; name: string }[] }>(
		await send(person.context, "GET", `/api/projects/${projectId}/boards`),
		200,
	);
	return body.boards;
}

export function scriptEditor(page: Page) {
	return page.getByLabel("Script", { exact: true });
}

// Opens the script and waits until it has synced with the server.
export async function openScript(page: Page, projectId: string) {
	await page.goto(`/p/${projectId}/script`);
	await expect(scriptEditor(page)).toBeVisible();
	await expect(saveStatus(page)).toHaveText("Saved");
}

export function saveStatus(page: Page) {
	return page.locator("footer").getByRole("status");
}

// Each element of the script as "type:text", without other people's cursors.
export async function scriptLines(page: Page): Promise<string[]> {
	return scriptEditor(page)
		.locator("p[data-element]")
		.evaluateAll((nodes) =>
			nodes.map((node) => {
				const copy = node.cloneNode(true) as Element;
				for (const caret of copy.querySelectorAll(
					".collaboration-carets__caret",
				))
					caret.remove();
				return `${node.getAttribute("data-element")}:${copy.textContent ?? ""}`;
			}),
		);
}

export async function scriptText(page: Page): Promise<string> {
	return (await scriptLines(page)).join("\n");
}
