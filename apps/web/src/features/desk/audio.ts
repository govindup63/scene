// How many peaks are saved for a sound. The drawn bars are resampled from these.
export const PEAK_COUNT = 400;

function round(value: number): number {
	return Math.round(value * 1000) / 1000;
}

// Mixes the channels to mono, splits the result into `count` slices, and takes the loudest
// sample in each, scaled so the loudest slice is 1.
export function extractPeaks(
	channels: Float32Array[],
	count = PEAK_COUNT,
): number[] {
	const length = Math.min(...channels.map((channel) => channel.length));
	const raw: number[] = [];
	for (let i = 0; i < count; i++) {
		const start = Math.min(Math.floor((i * length) / count), length - 1);
		const end = Math.max(start + 1, Math.floor(((i + 1) * length) / count));
		let peak = 0;
		for (let s = start; s < end; s++) {
			let sum = 0;
			for (const channel of channels) sum += channel[s] ?? 0;
			peak = Math.max(peak, Math.abs(sum / channels.length));
		}
		raw.push(peak);
	}
	const loudest = Math.max(0, ...raw);
	if (loudest === 0) return raw.map(() => 0);
	return raw.map((peak) => round(peak / loudest));
}

// Fewer bars than peaks keep the loudest peak of each group; more bars repeat peaks.
export function resamplePeaks(peaks: number[], bars: number): number[] {
	if (bars <= 0) return [];
	if (peaks.length === 0) return Array.from({ length: bars }, () => 0);
	const result: number[] = [];
	for (let i = 0; i < bars; i++) {
		const start = Math.floor((i * peaks.length) / bars);
		const end = Math.max(start + 1, Math.ceil(((i + 1) * peaks.length) / bars));
		let peak = 0;
		for (let p = start; p < end; p++) peak = Math.max(peak, peaks[p] ?? 0);
		result.push(peak);
	}
	return result;
}

export function barCount(width: number, bar: number, gap: number): number {
	return Math.max(0, Math.floor((width + gap) / (bar + gap)));
}

function known(duration: number): boolean {
	return Number.isFinite(duration) && duration > 0;
}

export function clampTime(time: number, duration: number): number {
	if (!known(duration)) return 0;
	return Math.min(duration, Math.max(0, time));
}

// Where a point lies around a circle, from 0 at twelve o'clock going clockwise to 1. `dx` and
// `dy` are measured from the centre, with `dy` growing downwards as on screen.
export function fractionAt(dx: number, dy: number): number {
	if (dx === 0 && dy === 0) return 0;
	const turn = Math.atan2(dx, -dy) / (2 * Math.PI);
	return turn < 0 ? turn + 1 : turn;
}

// A drag that crosses twelve o'clock stops at the end it came from instead of jumping to the
// other.
export function unwrapFraction(previous: number, next: number): number {
	if (next - previous > 0.5) return 0;
	if (previous - next > 0.5) return 1;
	return next;
}

// Levels from 0 to 1 for `count` bars around a ring, from an analyser's frequency bins. Each half
// of the ring spans the lowest quarter of the spectrum, mirrored so the ring is balanced.
export function liveLevels(bins: Uint8Array, count: number): number[] {
	const half = Math.ceil(count / 2);
	const used = Math.max(1, Math.floor(bins.length / 4));
	const side: number[] = [];
	for (let j = 0; j < half; j++) {
		const start = Math.floor((j * used) / half);
		const end = Math.max(start + 1, Math.floor(((j + 1) * used) / half));
		let level = 0;
		for (let b = start; b < end; b++) level = Math.max(level, bins[b] ?? 0);
		side.push(level / 255);
	}
	return Array.from(
		{ length: count },
		(_, i) => side[Math.min(i, count - 1 - i)] ?? 0,
	);
}

export function formatTime(seconds: number): string {
	const total =
		Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
	const hours = Math.floor(total / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	const secs = String(total % 60).padStart(2, "0");
	if (hours === 0) return `${minutes}:${secs}`;
	return `${hours}:${String(minutes).padStart(2, "0")}:${secs}`;
}

export function isPeaks(value: unknown): value is number[] {
	return (
		Array.isArray(value) &&
		value.length > 0 &&
		value.every(
			(peak) =>
				typeof peak === "number" &&
				Number.isFinite(peak) &&
				peak >= 0 &&
				peak <= 1,
		)
	);
}
