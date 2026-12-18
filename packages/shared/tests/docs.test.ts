import { describe, expect, it } from "vitest";
import {
	boardDocName,
	parseDocName,
	parseStatelessMessage,
	scriptDocName,
} from "../src/index";

describe("document names", () => {
	it("builds and parses script and board names", () => {
		expect(scriptDocName("p1")).toBe("script.p1");
		expect(boardDocName("b1")).toBe("board.b1");
		expect(parseDocName("script.p1")).toEqual({ kind: "script", id: "p1" });
		expect(parseDocName("board.b_2-x")).toEqual({ kind: "board", id: "b_2-x" });
	});

	it("refuses anything else", () => {
		for (const bad of [
			"",
			"script.",
			"board",
			"notes.p1",
			"script.p1.extra",
			"script.../etc",
			"script.a b",
		]) {
			expect(parseDocName(bad)).toBeNull();
		}
	});
});

describe("stateless messages", () => {
	it("parses known messages and rejects unknown ones", () => {
		expect(parseStatelessMessage('{"type":"boards-changed"}')).toEqual({
			type: "boards-changed",
		});
		expect(
			parseStatelessMessage('{"type":"access-changed","userId":"u1"}'),
		).toEqual({ type: "access-changed", userId: "u1" });
		expect(parseStatelessMessage('{"type":"access-changed"}')).toBeNull();
		expect(parseStatelessMessage('{"type":"nope"}')).toBeNull();
		expect(parseStatelessMessage("not json")).toBeNull();
	});
});
