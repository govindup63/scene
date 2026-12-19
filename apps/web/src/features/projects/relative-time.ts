const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

function toDate(value: Date | string): Date | null {
	const date = value instanceof Date ? value : new Date(value);
	return Number.isNaN(date.getTime()) || value === "" ? null : date;
}

function plural(count: number, unit: string) {
	return `${count} ${unit}${count === 1 ? "" : "s"} ago`;
}

// Calendar days between two local dates, so 23:30 last night is "yesterday" at 00:30 today.
function daysBetween(earlier: Date, later: Date) {
	const start = new Date(
		earlier.getFullYear(),
		earlier.getMonth(),
		earlier.getDate(),
	);
	const end = new Date(later.getFullYear(), later.getMonth(), later.getDate());
	return Math.round((end.getTime() - start.getTime()) / (24 * HOUR));
}

export function relativeTime(
	value: Date | string,
	now: Date = new Date(),
	locale?: string,
): string {
	const date = toDate(value);
	if (!date) return "";
	const elapsed = now.getTime() - date.getTime();
	if (elapsed < MINUTE) return "just now";
	if (elapsed < HOUR) return plural(Math.floor(elapsed / MINUTE), "minute");
	const days = daysBetween(date, now);
	if (days === 0) return plural(Math.floor(elapsed / HOUR), "hour");
	if (days === 1) return "yesterday";
	if (days < 7) return plural(days, "day");
	return new Intl.DateTimeFormat(locale, {
		month: "short",
		day: "numeric",
		year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
	}).format(date);
}

export function exactTime(value: Date | string, locale?: string): string {
	const date = toDate(value);
	if (!date) return "";
	return new Intl.DateTimeFormat(locale, {
		dateStyle: "long",
		timeStyle: "short",
	}).format(date);
}
