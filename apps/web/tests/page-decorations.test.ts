import { describe, expect, it } from "vitest";
import { planPages } from "../src/features/page/pagination";
import {
	PageDecorations,
	setPagePlan,
} from "../src/features/page/sheet-decorations";
import { el, elements, makeEditor, type } from "./page-helpers";

const shortActions = (count: number) =>
	Array.from({ length: count }, (_, i) => el("action", `Line ${i}.`));

function planned(count: number) {
	const editor = makeEditor(shortActions(count), { extra: [PageDecorations] });
	setPagePlan(editor, planPages(elements(editor), "film"));
	return editor;
}

describe("page breaks", () => {
	it("shows a numbered break before the first line of each new page", () => {
		const editor = planned(70);
		const breaks = [...editor.view.dom.querySelectorAll(".page-break")];
		expect(breaks.map((node) => node.textContent)).toEqual(["2.", "3."]);
		const lines = editor.view.dom.querySelectorAll("p[data-element]");
		expect(breaks[0]?.nextElementSibling).toBe(lines[28]);
		expect(breaks[1]?.nextElementSibling).toBe(lines[56]);
		expect(breaks[0]?.getAttribute("contenteditable")).toBe("false");
	});

	it("leaves the document itself alone", () => {
		const editor = makeEditor(shortActions(70), { extra: [PageDecorations] });
		const before = editor.getJSON();
		setPagePlan(editor, planPages(elements(editor), "film"));
		expect(editor.view.dom.querySelectorAll(".page-break")).toHaveLength(2);
		expect(editor.getJSON()).toEqual(before);
		expect(elements(editor)).toEqual(shortActions(70));
	});

	it("keeps its place between plans while the writer types", () => {
		const editor = planned(70);
		const { state } = editor.view;
		editor.view.dispatch(state.tr.insertText("New words. ", 1));
		const lines = editor.view.dom.querySelectorAll("p[data-element]");
		const first = editor.view.dom.querySelector(".page-break");
		expect(first?.nextElementSibling).toBe(lines[28]);
	});

	it("fills the rest of a short last page", () => {
		const editor = planned(3);
		expect(editor.view.dom.querySelector(".page-break")).toBeNull();
		expect(editor.view.dom.style.getPropertyValue("--last-fill")).toBe("50");
	});
});

describe("empty-script hint", () => {
	it("shows one line of help in an empty script until typing starts", () => {
		const editor = makeEditor([], { extra: [PageDecorations] });
		const line = () => editor.view.dom.querySelector("p[data-element]");
		expect(line()?.getAttribute("data-hint")).toMatch(/INT\. or EXT\./);
		expect(editor.getText()).toBe("");
		type(editor, "x");
		expect(line()?.hasAttribute("data-hint")).toBe(false);
	});

	it("is not shown to someone who cannot edit", () => {
		const editor = makeEditor([], { extra: [PageDecorations] });
		editor.setEditable(false);
		expect(
			editor.view.dom
				.querySelector("p[data-element]")
				?.hasAttribute("data-hint"),
		).toBe(false);
	});
});
