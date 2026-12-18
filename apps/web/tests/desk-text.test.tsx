import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { BoundTextarea } from "../src/features/desk/items/BoundTextarea";
import { createBoardStore } from "../src/features/desk/store";

function setup(initial: string, readOnly = false) {
	const doc = new Y.Doc();
	const store = createBoardStore(doc);
	const id = store.add({ type: "text", x: 0, y: 0, text: initial });
	const item = store.get(id);
	if (item?.type !== "text") throw new Error("text expected");
	render(
		<BoundTextarea
			text={item.text}
			label="Note"
			readOnly={readOnly}
			onChange={(value) => store.setText(id, value)}
		/>,
	);
	return { item, store, id };
}

describe("bound textarea", () => {
	it("shows the Y.Text and writes typing back to it", async () => {
		const { item } = setup("Rain");
		const box = screen.getByRole("textbox", { name: "Note" });
		expect(box).toHaveValue("Rain");
		const user = userEvent.setup();
		await user.click(box);
		await user.keyboard("{End} on tin");
		expect(item.text.toString()).toBe("Rain on tin");
	});

	it("shows other people's edits and keeps the caret in place", async () => {
		const { item } = setup("world");
		const box = screen.getByRole<HTMLTextAreaElement>("textbox", {
			name: "Note",
		});
		const user = userEvent.setup();
		await user.click(box);
		await user.keyboard("{End}");
		expect(box.selectionStart).toBe(5);
		act(() => {
			item.text.insert(0, "hello ");
		});
		expect(box).toHaveValue("hello world");
		expect(box.selectionStart).toBe(11);
	});

	it("is read-only for viewers", () => {
		setup("Rain", true);
		expect(screen.getByRole("textbox", { name: "Note" })).toHaveAttribute(
			"readonly",
		);
	});
});
