import { expect, type Page, test } from "@playwright/test";
import { boards, createProject, signUp } from "./helpers";

// DESIGN.md "Proof", the parts a script can hold the interface to: contrast measured from the
// colours the browser paints, and no screen scrolling sideways at the smallest and largest of the
// six window sizes.

// Every token pair DESIGN.md sets a floor for, resolved in the page and composited the way it
// is painted (tints over the panel they sit on, a dimmed button over the dialog behind it).
function measure() {
	const canvas = document.createElement("canvas");
	canvas.width = canvas.height = 1;
	const context = canvas.getContext("2d", { willReadFrequently: true });
	if (!context) throw new Error("no 2d context");
	const rgba = (css: string): number[] => {
		context.clearRect(0, 0, 1, 1);
		context.fillStyle = css;
		context.fillRect(0, 0, 1, 1);
		const [r = 0, g = 0, b = 0, a = 0] = context.getImageData(0, 0, 1, 1).data;
		return [r, g, b, a / 255];
	};
	const token = (name: string) => {
		const probe = document.createElement("span");
		probe.style.color = `var(--color-${name})`;
		document.body.append(probe);
		const value = getComputedStyle(probe).color;
		probe.remove();
		return rgba(value);
	};
	const over = (top: number[], under: number[], alpha = top[3] ?? 1) =>
		[0, 1, 2].map((i) => (top[i] ?? 0) * alpha + (under[i] ?? 0) * (1 - alpha));
	const luminance = (c: number[]) => {
		const f = (v: number) => {
			const s = v / 255;
			return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
		};
		return (
			0.2126 * f(c[0] ?? 0) + 0.7152 * f(c[1] ?? 0) + 0.0722 * f(c[2] ?? 0)
		);
	};
	const ratio = (a: number[], b: number[]) => {
		const [x, y] = [luminance(a), luminance(b)];
		return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
	};
	const backgrounds = ["canvas", "surface", "raised", "page"];
	const rows: { pair: string; ratio: number; need: number }[] = [];
	const check = (pair: string, a: number[], b: number[], need: number) =>
		rows.push({ pair, ratio: Math.round(ratio(a, b) * 100) / 100, need });
	for (const bg of backgrounds) {
		check(`ink on ${bg}`, token("ink"), token(bg), 7);
		check(`ink-2 on ${bg}`, token("ink-2"), token(bg), 4.5);
		check(`muted on ${bg}`, token("muted"), token(bg), 4.5);
		check(`focus outline (ink) on ${bg}`, token("ink"), token(bg), 3);
	}
	for (const bg of ["canvas", "surface", "raised"])
		check(`rule-strong on ${bg}`, token("rule-strong"), token(bg), 3);
	const tint = over(token("mark-tint"), token("surface"));
	check("ink on the current row", token("ink"), tint, 7);
	check("ink-2 on the current row", token("ink-2"), tint, 4.5);
	check("mark-edge on surface", token("mark-edge"), token("surface"), 3);
	check("mark-edge on the current row", token("mark-edge"), tint, 3);
	check("on-mark on mark (selection)", token("on-mark"), token("mark"), 7);
	for (const rev of [
		"ink",
		"blue",
		"pink",
		"yellow",
		"green",
		"goldenrod",
		"salmon",
		"cherry",
	])
		check(`rev-${rev} on the board`, token(`rev-${rev}`), token("canvas"), 3);
	// Collaborators' name labels: the text colour carets.ts gives each person colour.
	for (const label of document.querySelectorAll<HTMLElement>(".proof-label")) {
		const style = getComputedStyle(label);
		check(
			`caret label ${label.dataset.color}`,
			rgba(style.color),
			rgba(style.backgroundColor),
			4.5,
		);
	}
	// A disabled button still names what it does: its text against its dimmed fill.
	for (const variant of ["primary", "danger"]) {
		const fill = token(variant === "primary" ? "ink" : "danger");
		const dim = 0.65;
		const behind = token("raised");
		check(
			`disabled ${variant} button text`,
			over(token("on-ink"), behind, dim),
			over(fill, behind, dim),
			3,
		);
	}
	return rows;
}

for (const theme of ["light", "dark"] as const) {
	test(`contrast meets DESIGN.md in the ${theme} theme`, async ({ page }) => {
		await page.addInitScript(
			(t) => localStorage.setItem("scene:theme", t),
			theme,
		);
		await page.goto("/sign-in");
		await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
		await addCaretLabels(page);
		const rows = await page.evaluate(measure);
		const failing = rows.filter((row) => row.ratio < row.need);
		expect(rows.length).toBeGreaterThan(40);
		expect(failing).toEqual([]);
	});
}

// The built app does not expose its modules, so the labels are drawn here with the same
// classes and attributes carets.ts gives them, inside a sheet so page.css applies.
async function addCaretLabels(page: Page) {
	await page.evaluate(() => {
		const dark = new Set(["pink", "yellow", "goldenrod", "salmon"]);
		const sheet = document.createElement("div");
		sheet.className = "script-sheet";
		const editor = document.createElement("div");
		editor.className = "script-page";
		sheet.append(editor);
		for (const color of [
			"blue",
			"pink",
			"yellow",
			"green",
			"goldenrod",
			"salmon",
			"cherry",
		]) {
			const label = document.createElement("div");
			label.className = "collaboration-carets__label proof-label";
			label.dataset.color = color;
			label.dataset.text = dark.has(color) ? "ink" : "on-ink";
			label.style.backgroundColor = `var(--color-rev-${color})`;
			label.textContent = color;
			editor.append(label);
		}
		document.body.append(sheet);
	});
}

const SIZES = [
	{ width: 1024, height: 640 },
	{ width: 1920, height: 1080 },
];

test("no screen scrolls sideways at the smallest and largest window sizes", async ({
	browser,
}) => {
	const writer = await signUp(browser, "Widths");
	const projectId = await createProject(writer, "Widths");
	const [desk] = await boards(writer, projectId);
	if (!desk) throw new Error("no board");
	const { page } = writer;
	await page.addInitScript(
		(id) => localStorage.setItem(`scene:page:margin:${id}`, "open"),
		projectId,
	);
	const screens = [
		"/",
		`/p/${projectId}/script`,
		`/p/${projectId}/desk/${desk.id}`,
		`/p/${projectId}/settings`,
		"/no/such/page",
	];
	for (const size of SIZES) {
		await page.setViewportSize(size);
		for (const path of screens) {
			await page.goto(path);
			await page.waitForLoadState("networkidle");
			const widths = await page.evaluate(() => ({
				scroll: document.documentElement.scrollWidth,
				client: document.documentElement.clientWidth,
			}));
			expect(widths.scroll, `${path} at ${size.width}x${size.height}`).toBe(
				widths.client,
			);
		}
	}
});
