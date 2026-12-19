import { describe, expect, it } from "vitest";
import {
	exactTime,
	relativeTime,
} from "../src/features/projects/relative-time";

// A fixed "now": Friday 18 December 2026, 15:00 local time.
const now = new Date(2026, 11, 18, 15, 0, 0);

function ago(ms: number) {
	return new Date(now.getTime() - ms);
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

describe("relativeTime", () => {
	it("says just now for the last minute, and for a clock slightly ahead", () => {
		expect(relativeTime(now, now)).toBe("just now");
		expect(relativeTime(ago(59 * SECOND), now)).toBe("just now");
		expect(relativeTime(new Date(now.getTime() + 5 * SECOND), now)).toBe(
			"just now",
		);
	});

	it("counts minutes in the last hour", () => {
		expect(relativeTime(ago(MINUTE), now)).toBe("1 minute ago");
		expect(relativeTime(ago(12 * MINUTE), now)).toBe("12 minutes ago");
		expect(relativeTime(ago(59 * MINUTE), now)).toBe("59 minutes ago");
	});

	it("counts hours earlier the same day", () => {
		expect(relativeTime(ago(HOUR), now)).toBe("1 hour ago");
		expect(relativeTime(new Date(2026, 11, 18, 0, 5), now)).toBe(
			"14 hours ago",
		);
	});

	it("says yesterday for the day before, even when that was only hours ago", () => {
		expect(relativeTime(new Date(2026, 11, 17, 23, 30), now)).toBe("yesterday");
		expect(relativeTime(new Date(2026, 11, 17, 0, 1), now)).toBe("yesterday");
		const justAfterMidnight = new Date(2026, 11, 18, 0, 30);
		expect(relativeTime(new Date(2026, 11, 17, 22, 0), justAfterMidnight)).toBe(
			"yesterday",
		);
	});

	it("counts days within the week", () => {
		expect(relativeTime(new Date(2026, 11, 15, 9, 0), now)).toBe("3 days ago");
		expect(relativeTime(new Date(2026, 11, 12, 9, 0), now)).toBe("6 days ago");
	});

	it("gives a date after that, with the year only when it differs", () => {
		expect(relativeTime(new Date(2026, 11, 11, 9, 0), now, "en-US")).toBe(
			"Dec 11",
		);
		expect(relativeTime(new Date(2025, 5, 2, 9, 0), now, "en-US")).toBe(
			"Jun 2, 2025",
		);
	});

	it("accepts the ISO strings the server sends", () => {
		expect(relativeTime(ago(3 * MINUTE).toISOString(), now)).toBe(
			"3 minutes ago",
		);
	});

	it("returns nothing for a value that is not a date", () => {
		expect(relativeTime("", now)).toBe("");
		expect(exactTime("not a date")).toBe("");
	});
});

describe("exactTime", () => {
	it("gives the full date and time", () => {
		expect(exactTime(new Date(2026, 11, 17, 21, 5), "en-US")).toMatch(
			/December 17, 2026.*9:05/,
		);
	});
});
