import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
	barCount,
	clampTime,
	extractPeaks,
	formatTime,
	fractionAt,
	isPeaks,
	liveLevels,
	PEAK_COUNT,
	resamplePeaks,
	unwrapFraction,
} from "../src/features/desk/audio";
import { createBoardStore } from "../src/features/desk/store";

describe("extractPeaks", () => {
	it("takes the loudest sample in each slice and scales so the loudest slice is 1", () => {
		const samples = new Float32Array([
			0.1, -0.2, 0.05, 0.4, -0.1, 0, 0.2, -0.1,
		]);
		expect(extractPeaks([samples], 4)).toEqual([0.5, 1, 0.25, 0.5]);
	});

	it("mixes channels to mono before measuring", () => {
		const left = new Float32Array([0.5, 0.5, 0.2, 0.2]);
		const right = new Float32Array([0.5, -0.5, 0.2, 0.2]);
		// Mono is [0.5, 0, 0.2, 0.2]: the second sample cancels out.
		expect(extractPeaks([left, right], 2)).toEqual([1, 0.4]);
	});

	it("gives all zeros for silence instead of dividing by zero", () => {
		expect(extractPeaks([new Float32Array(100)], 5)).toEqual([0, 0, 0, 0, 0]);
	});

	it("fills every slice when there are fewer samples than slices", () => {
		const peaks = extractPeaks([new Float32Array([0.5, -1])], 4);
		expect(peaks).toHaveLength(4);
		expect(peaks).toEqual([0.5, 0.5, 1, 1]);
	});

	it("returns the default count of values between 0 and 1, rounded for storage", () => {
		const samples = Float32Array.from({ length: 10_000 }, (_, i) =>
			Math.sin(i / 7),
		);
		const peaks = extractPeaks([samples]);
		expect(peaks).toHaveLength(PEAK_COUNT);
		for (const peak of peaks) {
			expect(peak).toBeGreaterThanOrEqual(0);
			expect(peak).toBeLessThanOrEqual(1);
			expect(Math.round(peak * 1000) / 1000).toBe(peak);
		}
	});
});

describe("resamplePeaks", () => {
	it("keeps the loudest peak in each group when there are fewer bars than peaks", () => {
		expect(resamplePeaks([0.1, 0.9, 0.2, 0.3, 0.8, 0.1], 3)).toEqual([
			0.9, 0.3, 0.8,
		]);
	});

	it("repeats peaks when there are more bars than peaks", () => {
		expect(resamplePeaks([0.2, 0.6], 4)).toEqual([0.2, 0.2, 0.6, 0.6]);
	});

	it("returns nothing for no bars or no peaks", () => {
		expect(resamplePeaks([0.5], 0)).toEqual([]);
		expect(resamplePeaks([], 3)).toEqual([0, 0, 0]);
	});
});

describe("barCount", () => {
	it("fits as many bars and gaps as the width allows", () => {
		// 3 px bars with 2 px gaps: 10 bars need 48 px.
		expect(barCount(48, 3, 2)).toBe(10);
		expect(barCount(52, 3, 2)).toBe(10);
		expect(barCount(53, 3, 2)).toBe(11);
	});

	it("never goes below zero", () => {
		expect(barCount(0, 3, 2)).toBe(0);
		expect(barCount(-10, 3, 2)).toBe(0);
	});
});

describe("fractionAt", () => {
	it("measures clockwise from twelve o'clock around the centre", () => {
		expect(fractionAt(0, -10)).toBe(0);
		expect(fractionAt(10, 0)).toBe(0.25);
		expect(fractionAt(0, 10)).toBe(0.5);
		expect(fractionAt(-10, 0)).toBe(0.75);
		expect(fractionAt(-0.001, -10)).toBeCloseTo(1, 3);
	});

	it("gives 0 at the centre itself", () => {
		expect(fractionAt(0, 0)).toBe(0);
	});
});

describe("unwrapFraction", () => {
	it("follows the pointer around the ring", () => {
		expect(unwrapFraction(0.3, 0.35)).toBe(0.35);
		expect(unwrapFraction(0.9, 0.8)).toBe(0.8);
	});

	it("stops at the end or the start instead of jumping across twelve o'clock", () => {
		expect(unwrapFraction(0.97, 0.02)).toBe(1);
		expect(unwrapFraction(0.03, 0.96)).toBe(0);
	});
});

describe("liveLevels", () => {
	it("spreads the spectrum over each half of the ring, mirrored left and right", () => {
		// Only the lowest quarter is used: four of these sixteen bins, two per bar.
		const bins = new Uint8Array(16);
		bins[0] = 255;
		bins[2] = 51;
		bins[8] = 255;
		expect(liveLevels(bins, 4)).toEqual([1, 0.2, 0.2, 1]);
	});

	it("uses the lower part of the spectrum, where most of the sound is", () => {
		const bins = new Uint8Array(64).fill(255);
		bins.fill(0, 16);
		expect(liveLevels(bins, 8).every((level) => level === 1)).toBe(true);
	});

	it("is empty for no bars", () => {
		expect(liveLevels(new Uint8Array(8), 0)).toEqual([]);
	});
});

describe("clampTime", () => {
	it("keeps a seek inside the sound", () => {
		expect(clampTime(12 + 5, 60)).toBe(17);
		expect(clampTime(3 - 5, 60)).toBe(0);
		expect(clampTime(58 + 15, 60)).toBe(60);
		expect(clampTime(10, Number.NaN)).toBe(0);
	});
});

describe("formatTime", () => {
	it("writes minutes and seconds, and hours only when needed", () => {
		expect(formatTime(0)).toBe("0:00");
		expect(formatTime(2.9)).toBe("0:02");
		expect(formatTime(62)).toBe("1:02");
		expect(formatTime(600)).toBe("10:00");
		expect(formatTime(3747)).toBe("1:02:27");
		expect(formatTime(36_000)).toBe("10:00:00");
	});

	it("writes 0:00 for times that are not known yet", () => {
		expect(formatTime(Number.NaN)).toBe("0:00");
		expect(formatTime(Number.POSITIVE_INFINITY)).toBe("0:00");
		expect(formatTime(-4)).toBe("0:00");
	});
});

describe("isPeaks", () => {
	it("accepts a non-empty array of numbers from 0 to 1 only", () => {
		expect(isPeaks([0, 0.5, 1])).toBe(true);
		expect(isPeaks([])).toBe(false);
		expect(isPeaks([0.5, 2])).toBe(false);
		expect(isPeaks([0.5, "1"])).toBe(false);
		expect(isPeaks("0.5")).toBe(false);
	});
});

describe("board store and audio peaks", () => {
	function setup() {
		const doc = new Y.Doc();
		const store = createBoardStore(doc);
		const id = store.add({
			type: "audio",
			x: 0,
			y: 0,
			fileId: "f1",
			fileName: "memo.wav",
			mime: "audio/wav",
		});
		return { doc, store, id };
	}

	it("has no peaks or duration until they are saved", () => {
		const { store, id } = setup();
		const item = store.get(id);
		expect(item?.type).toBe("audio");
		expect(item && "peaks" in item).toBe(false);
		expect(item && "duration" in item).toBe(false);
	});

	it("saves peaks and duration on the item, outside the undo history", () => {
		const { doc, store, id } = setup();
		store.undoManager.stopCapturing();
		store.setAudioPeaks(id, [0.2, 1, 0.4], 12.5);
		expect(store.get(id)).toMatchObject({
			peaks: [0.2, 1, 0.4],
			duration: 12.5,
		});
		const map = doc.getMap<Y.Map<unknown>>("items").get(id);
		expect(map?.get("peaks")).toEqual([0.2, 1, 0.4]);
		expect(map?.get("duration")).toBe(12.5);
		// Undo takes back the drop, not the waveform.
		expect(store.undoManager.undoStack).toHaveLength(1);
	});

	it("ignores stored peaks that are not valid", () => {
		const { doc, store, id } = setup();
		const map = doc.getMap<Y.Map<unknown>>("items").get(id);
		map?.set("peaks", [3, "x"]);
		map?.set("duration", -1);
		const item = store.get(id);
		expect(item && "peaks" in item).toBe(false);
		expect(item && "duration" in item).toBe(false);
	});

	it("only writes peaks to audio items", () => {
		const { doc, store } = setup();
		const image = store.add({
			type: "image",
			x: 0,
			y: 0,
			fileId: "f2",
			fileName: "a.png",
			mime: "image/png",
		});
		store.setAudioPeaks(image, [0.5], 1);
		expect(doc.getMap<Y.Map<unknown>>("items").get(image)?.has("peaks")).toBe(
			false,
		);
	});
});
