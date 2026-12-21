// Where everything goes on the two "Low Tide" boards, in board units (1 unit is 1 px at 100%).
//
// The main board is one wall in three columns over a band of mood pictures:
//
//   story:  logline and a note to fix | the key to the card colours | relationships
//           the tension chart          | Nell, August, Tomas frames  | sound, link, a note
//           the colour script          |                             |
//   look:   a note, then six photographs in script order (the kitchen last, under the sound)
//
// Every gap is a multiple of 4, as on the interface's own grid.

import { type SceneFacts, turnPoint } from "./art";
import type { End, Item } from "./board";
import { CARD_KEY, type CharacterName, PEOPLE } from "./story";

export type Files = Record<
	string,
	{ fileId: string; fileName: string; mime: string }
>;

type Indexed = {
	items: Item[];
	arrows: { from: number | End; to: number | End; color: string }[];
};

const STROKE_SIZE = 6;

function note(
	x: number,
	y: number,
	w: number,
	h: number,
	text: string,
	tag?: string,
): Item {
	return {
		type: "text",
		x,
		y,
		w,
		h,
		text,
		...(tag && tag !== "Ink" ? { tag } : {}),
	};
}

function picture(
	files: Files,
	name: string,
	x: number,
	y: number,
	w: number,
	h: number,
): Item {
	const file = files[name];
	if (!file) throw new Error(`no file for ${name}`);
	return { type: "image", x, y, w, h, ...file };
}

// A loose ring drawn by hand around a point: one and a bit turns, a little uneven, the way a pen
// circles something on a printout. Points are relative to the drawing's own corner, as the Desk
// stores them.
function ring(cx: number, cy: number, rx: number, ry: number): Item {
	const points: [number, number, number][] = [];
	const steps = 64;
	for (let i = 0; i <= steps; i++) {
		const t = (i / steps) * Math.PI * 2.25 - 2.4;
		const wobble = 1 + 0.05 * Math.sin(i * 0.7) + (i / steps) * 0.07;
		points.push([
			cx + Math.cos(t) * rx * wobble,
			cy + Math.sin(t) * ry * wobble - (i / steps) * 6,
			0.5,
		]);
	}
	const xs = points.map(([x]) => x);
	const ys = points.map(([, y]) => y);
	const x = Math.min(...xs) - STROKE_SIZE;
	const y = Math.min(...ys) - STROKE_SIZE;
	return {
		type: "drawing",
		x,
		y,
		w: Math.max(...xs) - x + STROKE_SIZE,
		h: Math.max(...ys) - y + STROKE_SIZE,
		color: "Cherry",
		points: points.map(([px, py, p]) => [px - x, py - y, p]),
	};
}

// The board's geometry, all in one place so the screenshots can find things.
export const MAIN = {
	chart: { x: 0, y: 116, w: 920, h: 520 },
	colours: { x: 0, y: 664, w: 920, h: 236 },
	frames: { x: 968, y: 116, w: 602, h: 248, gap: 20 },
	relationships: { x: 1618, y: 0, w: 440, h: 430 },
	band: { y: 948, h: 220 },
	width: 2058,
};

// The photographs in the band, in order, with their width at the band's height and the point of
// each photograph (0 to 1 across and down) to keep in view when it is cropped.
export const BAND_PHOTOS = [
	{ name: "lighthouse-at-dawn", w: 293, fx: 0.55, fy: 0.5 },
	{ name: "fresnel-lens", w: 220, fx: 0.55, fy: 0.5 },
	{ name: "lighthouse-at-low-tide", w: 320, fx: 0.5, fy: 0.24 },
	{ name: "lighthouse-stairs", w: 220, fx: 0.5, fy: 0.5 },
	{ name: "lighthouse-at-night", w: 320, fx: 0.5, fy: 0.62 },
	{ name: "keepers-kitchen", w: 320, fx: 0.5, fy: 0.5 },
] as const;

// The causeway on the Locations board: the same photograph, cut wider.
export const LOCATIONS_PHOTO = {
	name: "lighthouse-at-low-tide-wide",
	source: "lighthouse-at-low-tide",
	w: 448,
	h: 288,
	fx: 0.5,
	fy: 0.22,
} as const;

export function mainBoard(
	files: Files,
	characters: Record<CharacterName, string>,
	facts: SceneFacts[],
): Indexed {
	const items: Item[] = [];
	const add = (item: Item) => items.push(item) - 1;

	// Row one: what the film is, what to fix next, and how to read the cards.
	add(
		note(
			0,
			0,
			560,
			88,
			"Low Tide. A lighthouse keeper has until March before a box on a pole does his job. He calls his daughter home to see the light go out.",
		),
	);
	const toFix = add(
		note(
			584,
			0,
			336,
			88,
			"To fix: the stairs let all the air out after the causeway. Cut them, or give Nell a reason to run.",
			"Yellow",
		),
	);
	add(
		note(
			968,
			0,
			602,
			88,
			"Cards in the frames: green is what they want, cherry is what they will not say, yellow is a habit, plain is from before the story.",
		),
	);

	// The tension chart and the colour script, one above the other on the same page grid.
	const { chart, colours } = MAIN;
	add(picture(files, "tension-chart", chart.x, chart.y, chart.w, chart.h));
	add(
		picture(files, "colour-script", colours.x, colours.y, colours.w, colours.h),
	);

	// The dip between the causeway and the kitchen, ringed in red pencil.
	const causeway = turnPoint(facts, 2);
	const stairs = turnPoint(facts, 3);
	const ringed = add(
		ring(
			chart.x + (causeway.x + stairs.x) / 2 + 8,
			chart.y + (causeway.y + stairs.y) / 2 + 12,
			120,
			52,
		),
	);

	// The three people, each a frame: portrait on the left, four cards in the colour code.
	const { frames } = MAIN;
	const frameIndex: Record<string, number> = {};
	const order = ["want", "unsaid", "habit", "before"] as const;
	PEOPLE.forEach((person, i) => {
		const fx = frames.x;
		const fy = frames.y + i * (frames.h + frames.gap);
		frameIndex[person.name] = add({
			type: "character",
			x: fx,
			y: fy,
			w: frames.w,
			h: frames.h,
			characterRef: characters[person.name],
		});
		add(
			picture(
				files,
				`portrait-${person.name.toLowerCase()}`,
				fx + 20,
				fy + 52,
				134,
				178,
			),
		);
		order.forEach((kind, k) => {
			const cx = fx + 174 + (k % 2) * (199 + 10);
			const cy = fy + 52 + Math.floor(k / 2) * (84 + 10);
			add(note(cx, cy, 199, 84, person.cards[kind], CARD_KEY[kind]));
		});
	});

	// The right-hand column: how they are tied together, and the sound of the place.
	const { relationships } = MAIN;
	add(
		picture(
			files,
			"relationships",
			relationships.x,
			relationships.y,
			relationships.w,
			relationships.h,
		),
	);
	add({
		type: "link",
		x: 1618,
		y: 462,
		w: 196,
		h: 84,
		url: "https://en.wikipedia.org/wiki/Foghorn",
		title: "How a foghorn works",
	});
	add(
		note(
			1618,
			570,
			196,
			132,
			"The foghorn sounds every thirty seconds in the kitchen. Nobody speaks until it ends.",
		),
	);
	const sound = add({
		type: "audio",
		x: 1838,
		y: 462,
		w: 220,
		h: 300,
		...need(files, "foghorn"),
	});

	// The band: the look of the film, a note to start it, the pictures in a row.
	const { band } = MAIN;
	const opening = add(
		note(
			0,
			band.y,
			200,
			132,
			"Open on the lamp going dark. We do not see the sea until Nell does.",
		),
	);
	const widths = 200 + BAND_PHOTOS.reduce((sum, { w }) => sum + w, 0);
	const gap = (MAIN.width - widths) / BAND_PHOTOS.length;
	let x = 200 + gap;
	const placed: Record<string, number> = {};
	for (const { name, w } of BAND_PHOTOS) {
		placed[name] = add(picture(files, name, Math.round(x), band.y, w, band.h));
		x += w + gap;
	}

	// The key moment on the chart, from the man who hands it over.
	const key = turnPoint(facts, 5);
	const arrows: Indexed["arrows"] = [
		{ from: toFix, to: ringed, color: "Cherry" },
		{
			from: frameIndex.August as number,
			to: { itemId: null, x: chart.x + key.x + 14, y: chart.y + key.y + 12 },
			color: "Goldenrod",
		},
		{
			from: opening,
			to: placed["lighthouse-at-dawn"] as number,
			color: "Ink",
		},
		{ from: sound, to: placed["keepers-kitchen"] as number, color: "Ink" },
	];
	return { items, arrows };
}

function need(files: Files, name: string) {
	const file = files[name];
	if (!file) throw new Error(`no file for ${name}`);
	return file;
}

// The second board: the place itself, a plan with notes beside it.
export function locationsBoard(files: Files): Indexed {
	const items: Item[] = [];
	const add = (item: Item) => items.push(item) - 1;
	add(picture(files, "brannock-point-plan", 0, 0, 720, 520));
	const cards: [string, string][] = [
		[
			"The causeway: dry for about four hours either side of low water. The tables are wrong.",
			"Blue",
		],
		[
			"The stairwell: a hundred and twelve steps. The bottom one is under the sand until June.",
			"Ink",
		],
		[
			"The lamp room: brass, glass, paraffin. Too small for three people.",
			"Goldenrod",
		],
		["The kitchen: built round the range. The window faces the light.", "Ink"],
	];
	cards.forEach(([text, tag], i) => {
		add(note(752 + (i % 2) * 232, Math.floor(i / 2) * 112, 216, 96, text, tag));
	});
	const causeway = add(
		picture(
			files,
			LOCATIONS_PHOTO.name,
			752,
			232,
			LOCATIONS_PHOTO.w,
			LOCATIONS_PHOTO.h,
		),
	);
	return {
		items,
		arrows: [
			{ from: causeway, to: { itemId: null, x: 436, y: 328 }, color: "Ink" },
		],
	};
}
