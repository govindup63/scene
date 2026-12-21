// The sample project the readme's screenshots show: a short film called "Low Tide". Everything on
// its boards, and every chart drawn for them, is taken from this file.

export const SCRIPT = `Title: Low Tide
Credit: Written by
Author: Ines Calloway
Draft date: 20 December 2026
Contact:
    ines@example.com

FADE IN:

EXT. BRANNOCK POINT LIGHTHOUSE - DAWN

A white tower on a black rock, the sea pulled far back from it. Weed, puddles, a rusted chain running out to nothing.

NELL ASHBY (34), a coat too thin for the wind, crosses the wet sand with a holdall. She stops at the bottom of the steps and looks up.

The lamp turns. Once. Twice. Then it stutters and goes dark.

NELL
Of course it does.

INT. LIGHTHOUSE - LAMP ROOM - CONTINUOUS

Brass, glass, and a smell of paraffin. AUGUST ASHBY (68), in a cardigan buttoned wrong, is on his knees with a screwdriver in the guts of the lamp.

He does not turn around.

AUGUST
You're early.

NELL
You said the funeral was Thursday.

AUGUST
It is Thursday. You're early for the lamp.

She sets the holdall down. Looks at the cold lens, taller than she is.

NELL
Dad. Whose funeral?

AUGUST
(tapping the lamp)
Hers. The Board writes in March. After that a box on a pole does her job, and nobody climbs these stairs again.

He finally looks at her.

AUGUST (CONT'D)
I thought you'd want to see her go out properly.

The lamp clicks, hums, and catches. Light swings across both their faces.

EXT. CAUSEWAY - DAY

A narrow road of stones across the sand, already shining at the edges. A mud-spattered estate car sits nose-down in a puddle, one wheel spinning.

TOMAS REYES (40s), a surveyor's tripod over one shoulder and a folder of drawings under the other, climbs out into water up to his ankles.

Nell watches from the rocks, arms folded.

TOMAS
Is it always this fast?

NELL
Twice a day. Since before you were born.

TOMAS
The tables said I had until two.

NELL
The tables are written by people who live inland.

He looks back at the car. The sea has reached the rear bumper.

TOMAS
I'm here about the light.

NELL
I know what you're here about.

She takes the tripod off his shoulder without asking and starts back towards the tower.

NELL (CONT'D)
Leave the car. It'll still be there at six. Mostly.

INT. LIGHTHOUSE - STAIRWELL - DAY

A white spiral of stone steps, worn to a dip in the middle. Tomas climbs with a laser measure, stopping every few turns to aim it at the wall.

Nell passes him going up, two steps at a time, his tripod under her arm.

TOMAS
How many?

NELL
A hundred and twelve.

TOMAS
(reading the measure)
A hundred and eleven.

NELL
The bottom one is under the sand until June.

She is round the curve before he can write it down.

INT. KEEPER'S COTTAGE - KITCHEN - NIGHT

A low room built around a black range. Three plates, one of them chipped. The foghorn sounds outside, long and low, every thirty seconds.

August ladles stew. Tomas sits very straight, his drawings on the chair beside him.

AUGUST
Mr Reyes measures things.

TOMAS
Distances, mostly. Sight lines. Where a light needs to be seen from.

AUGUST
From the sea.

TOMAS
From a satellite, these days.

Nell puts a glass of water in front of Tomas a little harder than she needs to.

NELL
He wants to know where to put the pole.

AUGUST
(mild)
Nell.

NELL
It's all right. He's honest about it. That's more than the letter was.

The foghorn sounds. Nobody speaks until it ends.

TOMAS
(quietly)
I grew up in a town with a light like this one. They switched it to automatic when I was nine.

AUGUST
And?

TOMAS
And it never missed a night. I hated it for that.

August looks at him for a long moment, then pushes the bread across the table.

EXT. LIGHTHOUSE - GALLERY - NIGHT

Wind. The beam sweeps over black water, finds the causeway, finds the drowned estate car, moves on.

Nell and August stand at the rail.

NELL
You could have sent the letter to me. I'd have fought it.

AUGUST
I know. That's why I didn't.

NELL
So what was I for?

AUGUST
(beat)
Someone has to know how she's lit. After.

He takes her hand and puts the brass key to the lamp room in it.

The light comes round again.

EXT. BRANNOCK POINT LIGHTHOUSE - DAWN

March. The same rock, the same sea pulled far back. The tower is dark.

At the end of the causeway a grey box on a steel pole blinks white, once every ten seconds, exactly.

Nell sits on the bottom step. The brass key hangs on a string round her neck.

She watches the box blink. Then she stands, unlocks the door, and goes in.

High above her, in the lamp room, a match flares.

FADE OUT.
`;

export type CharacterName = "Nell" | "August" | "Tomas";

// The revision colour each character's frame should have. A frame's colour comes from the
// character's id, so the screenshot script makes characters until the id gives this colour.
export const CHARACTER_COLOURS: Record<CharacterName, string> = {
	Nell: "Salmon",
	August: "Goldenrod",
	Tomas: "Blue",
};

// The colour code for the cards in each frame, written out on the board's key card.
export const CARD_KEY = {
	want: "Green",
	unsaid: "Cherry",
	habit: "Yellow",
	before: "Ink",
} as const;

export const PEOPLE: {
	name: CharacterName;
	// A crop of an archival photograph (see photos/CREDITS.md), pinned as visual reference.
	portrait: { photo: string; fx: number; fy: number; zoom: number };
	cards: Record<keyof typeof CARD_KEY, string>;
}[] = [
	{
		name: "Nell",
		portrait: { photo: "woman-in-a-dark-coat", fx: 0.5, fy: 0.42, zoom: 1.15 },
		cards: {
			want: "To be asked to stay, not told to.",
			unsaid: "She came back for him, not for the lamp.",
			habit: "Climbs the stairs two at a time. Counts them anyway.",
			before: "Left at nineteen, on the last bus off the point.",
		},
	},
	{
		name: "August",
		portrait: { photo: "lighthouse-keeper", fx: 0.3, fy: 0.36, zoom: 1.55 },
		cards: {
			want: "To see the lamp go out properly, with Nell there.",
			unsaid: 'Never says "automated". He says "the letter".',
			habit: 'Talks to the lamp. Calls it "she".',
			before: "Keeper for forty years. Lit her the night Nell was born.",
		},
	},
	{
		name: "Tomas",
		portrait: { photo: "surveyors-at-a-cairn", fx: 0.42, fy: 0.62, zoom: 1.2 },
		cards: {
			want: "To do the job well and be gone before the tide.",
			unsaid: "He asked to be sent to Brannock Point.",
			habit: "Measures everything. Paces a room before he sits.",
			before: "Grew up under a light that went automatic when he was nine.",
		},
	},
];

// One entry per scene, in script order. `tension` is the writer's own reading of each scene,
// from 0 to 10; `turn` is the moment that changes it, and whose moment it is. `still` is the
// crop of a photograph that stands for the scene in the colour script: which photograph, the
// point to centre on (0 to 1 across and down), and how far to zoom in past covering the swatch.
export const SCENES: {
	short: string;
	tension: number;
	turn?: { label: string; who: CharacterName };
	still: { photo: string; fx: number; fy: number; zoom: number };
}[] = [
	{
		short: "The point",
		tension: 2.5,
		turn: { label: "The lamp goes dark", who: "Nell" },
		still: { photo: "lighthouse-at-dawn", fx: 0.5, fy: 0.42, zoom: 1.5 },
	},
	{
		short: "Lamp room",
		tension: 5,
		turn: { label: '"Whose funeral?"', who: "August" },
		still: { photo: "fresnel-lens", fx: 0.5, fy: 0.5, zoom: 1.3 },
	},
	{
		short: "Causeway",
		tension: 6,
		turn: { label: "The tide takes the car", who: "Tomas" },
		still: { photo: "lighthouse-at-low-tide", fx: 0.62, fy: 0.24, zoom: 1.7 },
	},
	{
		short: "Stairs",
		tension: 4,
		still: { photo: "lighthouse-stairs", fx: 0.55, fy: 0.5, zoom: 1.2 },
	},
	{
		short: "Kitchen",
		tension: 7.5,
		turn: { label: '"I hated it for that."', who: "Tomas" },
		still: { photo: "keepers-kitchen", fx: 0.5, fy: 0.42, zoom: 1.7 },
	},
	{
		short: "Gallery",
		tension: 9,
		turn: { label: "The key", who: "August" },
		still: { photo: "lighthouse-at-night", fx: 0.5, fy: 0.55, zoom: 1.7 },
	},
	{
		short: "The point",
		tension: 5,
		turn: { label: "A match in the lamp room", who: "Nell" },
		still: { photo: "lighthouse-at-dawn", fx: 0.86, fy: 0.64, zoom: 2.4 },
	},
];

export const ACTS: { name: string; scenes: [number, number] }[] = [
	{ name: "Act one", scenes: [0, 1] },
	{ name: "Act two", scenes: [2, 4] },
	{ name: "Act three", scenes: [5, 6] },
];
