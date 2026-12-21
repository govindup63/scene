// The pictures pinned to the "Low Tide" boards, drawn as SVG. Each function returns a picture's
// size in board units and its SVG; render.ts turns them into PNG files at twice that size.
//
// Two families share one palette:
// - portraits: flat bands of colour, like a screen print, in the slate and fog of the point with
//   the lamp's warm light as the only accent (the mood pictures are photographs, in photos.ts);
// - charts and the plan: ink on paper, IBM Plex Sans for labels and Courier Prime where they
//   quote the script, with the revision colours (DESIGN.md) for the characters.
import { ACTS, CHARACTER_COLOURS, type CharacterName, SCENES } from "./story";

export type Picture = { name: string; w: number; h: number; svg: string };

// The revision colours, light values (DESIGN.md).
export const REVISION: Record<string, string> = {
	Ink: "#17171a",
	Blue: "#3f6fd8",
	Pink: "#d8518b",
	Yellow: "#9e7e00",
	Green: "#2c8551",
	Goldenrod: "#b47413",
	Salmon: "#dc5734",
	Cherry: "#b8322f",
};

const INK = "#17171a";
const INK_2 = "#4a4a50";
const MUTED = "#68686f";
const RULE = "#dadad6";
const PAPER = "#fbfaf7";

// The mood palette.
const LAMP = "#f2cf7a";
const FIGURE = "#1b2027";

const SANS = `font-family="IBM Plex Sans"`;
const SCRIPT_FONT = `font-family="Courier Prime"`;

function colourOf(who: CharacterName): string {
	return REVISION[CHARACTER_COLOURS[who]] ?? INK;
}

function svg(w: number, h: number, body: string, defs = ""): string {
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs>${body}</svg>`;
}

// A fine, still grain over the flat colour, so the prints read as ink on paper rather than as
// vector fills.
const GRAIN = `<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="table" tableValues="0 0.10"/></feComponentTransfer></filter>`;

function grain(w: number, h: number) {
	return `<rect width="${w}" height="${h}" filter="url(#grain)"/>`;
}

function escapeXml(text: string) {
	return text
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
}

// A seeded random, so every picture is the same on every run.
function seeded(seed: number) {
	let state = seed;
	return () => {
		state = (state * 16807) % 2147483647;
		return state / 2147483647;
	};
}

// --- Portraits -----------------------------------------------------------------------------

const BUST =
	"M6,200 C8,168 24,146 52,137 C58,135 62,131 63,124 L63,110 L87,110 L87,124 C88,131 92,135 98,137 C126,146 142,168 144,200 Z";

function portrait(
	name: string,
	ground: [string, string, string],
	rim: string,
	head: string,
	front: string,
	behind = "",
): Picture {
	const w = 150;
	const h = 200;
	const figure = `${behind}<path d="${BUST}"/><ellipse cx="75" cy="84" rx="24" ry="30"/>${head}`;
	const body = `
	<rect width="${w}" height="${h}" fill="${ground[0]}"/>
	<rect y="118" width="${w}" height="${h}" fill="${ground[1]}"/>
	<rect y="150" width="${w}" height="${h}" fill="${ground[2]}"/>
	<g fill="${rim}" color="${rim}" stroke="none" transform="translate(-2.6,-1.2)">${figure}</g>
	<g fill="${FIGURE}" color="${FIGURE}" stroke="none">${figure}</g>
	${front}
	${grain(w, h)}`;
	return { name: `portrait-${name}`, w, h, svg: svg(w, h, body, GRAIN) };
}

export function portraits(): Picture[] {
	return [
		portrait(
			"nell",
			["#a3adb1", "#c0c5c2", "#d9d3c0"],
			"#efe3bd",
			// Hair to the jaw, blown out to the right by the wind, and a coat collar turned up.
			`<path d="M50,98 C44,70 52,50 74,48 C96,46 106,62 104,82 C110,94 122,102 138,102 C126,113 108,111 100,104 L98,90 C98,76 92,66 76,66 C62,66 56,78 56,94 C56,102 57,110 59,116 C53,114 51,106 50,98 Z"/>
			<path d="M53,138 L50,118 L66,128 Z"/><path d="M97,138 L100,118 L84,128 Z"/>`,
			`<path d="M53,138 L50,118 L66,128 M97,138 L100,118 L84,128" fill="none" stroke="#3a4450" stroke-width="1.2"/>`,
		),
		portrait(
			"august",
			["#8a6a3c", "#a57d44", "#c79a52"],
			LAMP,
			// Close-cut hair at the sides.
			`<path d="M52,80 C53,66 58,61 62,61 L60,84 Z"/><path d="M98,80 C97,66 92,61 88,61 L90,84 Z"/>`,
			// The glasses catch the lamp; the cardigan is buttoned one hole out.
			`<circle cx="65" cy="86" r="7" fill="none" stroke="${LAMP}" stroke-width="1.6"/>
			<circle cx="85" cy="86" r="7" fill="none" stroke="${LAMP}" stroke-width="1.6"/>
			<line x1="72" y1="86" x2="78" y2="86" stroke="${LAMP}" stroke-width="1.4"/>
			<path d="M58,138 L75,176 L92,138" fill="none" stroke="#5a4426" stroke-width="2"/>
			<circle cx="73" cy="184" r="2.2" fill="#c79a52"/><circle cx="77" cy="194" r="2.2" fill="#c79a52"/>`,
		),
		portrait(
			"tomas",
			["#c4cbca", "#d3d8d4", "#e2e3dc"],
			"#f6f5f0",
			// A wool hat with a turned-up band.
			`<path d="M49,80 C47,52 61,43 75,43 C89,43 103,52 101,80 Z"/><rect x="48" y="72" width="54" height="12" rx="4"/>`,
			`<line x1="50" y1="78" x2="100" y2="78" stroke="#f6f5f0" stroke-width="1" opacity="0.55"/>`,
			// The tripod on his shoulder, legs up behind his head.
			`<g stroke="currentColor" stroke-width="3.2" fill="none" stroke-linecap="round"><line x1="116" y1="150" x2="128" y2="16"/><line x1="116" y1="150" x2="140" y2="24"/><line x1="116" y1="150" x2="118" y2="12"/></g><rect x="108" y="142" width="18" height="12" rx="2"/>`,
		),
	];
}

// --- Charts --------------------------------------------------------------------------------

function eighthsLabel(eighths: number) {
	const whole = Math.floor(eighths / 8);
	const rest = eighths % 8;
	if (whole === 0) return `${rest}/8`;
	return rest === 0 ? `${whole}` : `${whole} ${rest}/8`;
}

// A smooth line through points (Catmull-Rom as cubic Béziers), never overshooting far.
function smooth(points: { x: number; y: number }[]) {
	const p = points;
	let d = `M${p[0]?.x.toFixed(1)},${p[0]?.y.toFixed(1)}`;
	for (let i = 0; i < p.length - 1; i++) {
		const p0 = p[i - 1] ?? p[i];
		const p1 = p[i];
		const p2 = p[i + 1];
		const p3 = p[i + 2] ?? p2;
		if (!p0 || !p1 || !p2 || !p3) continue;
		const t = 0.18;
		const c1 = { x: p1.x + (p2.x - p0.x) * t, y: p1.y + (p2.y - p0.y) * t };
		const c2 = { x: p2.x - (p3.x - p1.x) * t, y: p2.y - (p3.y - p1.y) * t };
		d += ` C${c1.x.toFixed(1)},${c1.y.toFixed(1)} ${c2.x.toFixed(1)},${c2.y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
	}
	return d;
}

export type SceneFacts = { heading: string; eighths: number };

function headingParts(heading: string) {
	const match = heading.match(/^(INT|EXT)\.?\s+(.*?)\s+-\s+([^-]+)$/);
	return {
		tag: match?.[1] ?? "",
		place: match?.[2] ?? heading,
		time: match?.[3]?.trim() ?? "",
	};
}

function titleCase(text: string) {
	return text.charAt(0) + text.slice(1).toLowerCase();
}

// The tension chart's frame, shared by the chart and by turnPoint.
const CHART = { w: 920, h: 520, left: 64, right: 884, top: 150, bottom: 362 };

// Where each turn's label sits: above or below its dot, and which way it reads.
const TURN_LABELS: Record<
	number,
	{ lift: number; anchor: "start" | "middle" | "end"; dx: number }
> = {
	0: { lift: -26, anchor: "start", dx: 8 },
	1: { lift: 40, anchor: "middle", dx: 0 },
	2: { lift: 30, anchor: "middle", dx: 0 },
	4: { lift: 34, anchor: "middle", dx: 0 },
	5: { lift: 26, anchor: "middle", dx: 0 },
	6: { lift: -28, anchor: "end", dx: -4 },
};

function chartScale(facts: SceneFacts[]) {
	const total = facts.reduce((sum, scene) => sum + scene.eighths, 0);
	const unit = (CHART.right - CHART.left) / total;
	const starts: number[] = [];
	let at = 0;
	for (const scene of facts) {
		starts.push(at);
		at += scene.eighths;
	}
	const sx = (eighths: number) => CHART.left + eighths * unit;
	const sy = (tension: number) =>
		CHART.bottom - (tension / 10) * (CHART.bottom - CHART.top);
	const mid = (i: number) =>
		sx((starts[i] ?? 0) + (facts[i]?.eighths ?? 0) / 2);
	return { total, unit, starts, sx, sy, mid };
}

// Where a scene's point on the curve is, in the chart's own units, so the board can point an
// arrow or draw a ring at a turn.
export function turnPoint(facts: SceneFacts[], scene: number) {
	const { sy, mid } = chartScale(facts);
	return { x: mid(scene), y: sy(SCENES[scene]?.tension ?? 0) };
}

// Tension across the film, plotted against the page, with the script's scenes as a strip
// beneath it at their real lengths in eighths.
export function tensionChart(facts: SceneFacts[]): Picture {
	const { w, h, left, right, top: plotTop, bottom: plotBottom } = CHART;
	const { total, unit, starts, sx, sy, mid } = chartScale(facts);

	const curvePoints = [
		{ x: sx(0), y: sy(1.5) },
		...SCENES.map((scene, i) => ({ x: mid(i), y: sy(scene.tension) })),
		{ x: sx(total), y: sy(3.5) },
	];
	const line = smooth(curvePoints);
	const area = `${line} L${sx(total)},${plotBottom} L${sx(0)},${plotBottom} Z`;

	const grid = [0, 5, 10]
		.map(
			(value) =>
				`<line x1="${left}" y1="${sy(value)}" x2="${right}" y2="${sy(value)}" stroke="${RULE}" stroke-width="1" ${value === 0 ? "" : 'stroke-dasharray="2 4"'}/><text x="${left - 12}" y="${sy(value) + 4}" text-anchor="end" ${SANS} font-size="11" fill="${MUTED}">${value}</text>`,
		)
		.join("");
	const bounds = starts
		.slice(1)
		.map(
			(start) =>
				`<line x1="${sx(start)}" y1="${plotTop - 8}" x2="${sx(start)}" y2="${plotBottom}" stroke="${RULE}" stroke-width="1"/>`,
		)
		.join("");
	const pages = Array.from({ length: Math.floor(total / 8) + 1 }, (_, page) => {
		const x = sx(page * 8);
		return `<line x1="${x}" y1="${plotBottom}" x2="${x}" y2="${plotBottom + 5}" stroke="${INK_2}" stroke-width="1"/><text x="${x}" y="${plotBottom + 19}" text-anchor="${page === 0 ? "start" : "middle"}" ${SANS} font-size="11" fill="${MUTED}">${page === 0 ? "Page 0" : page}</text>`;
	}).join("");

	const acts = ACTS.map((act) => {
		const x1 = sx(starts[act.scenes[0]] ?? 0) + 3;
		const last = act.scenes[1];
		const x2 = sx((starts[last] ?? 0) + (facts[last]?.eighths ?? 0)) - 3;
		return `<path d="M${x1},${plotTop - 30} L${x1},${plotTop - 36} L${x2},${plotTop - 36} L${x2},${plotTop - 30}" fill="none" stroke="${INK_2}" stroke-width="1"/><text x="${(x1 + x2) / 2}" y="${plotTop - 44}" text-anchor="middle" ${SANS} font-size="12.5" font-weight="500" fill="${INK_2}">${act.name}</text>`;
	}).join("");

	const turns = SCENES.map((scene, i) => {
		const place = TURN_LABELS[i];
		if (!scene.turn || !place) return "";
		const x = mid(i);
		const y = sy(scene.tension);
		const colour = colourOf(scene.turn.who);
		const above = place.lift > 0;
		const ly = y - place.lift;
		const leader = above
			? `<line x1="${x}" y1="${y - 9}" x2="${x}" y2="${ly + 6}" stroke="${colour}" stroke-width="1.2"/>`
			: "";
		return `${leader}<circle cx="${x}" cy="${y}" r="6.5" fill="${colour}" stroke="${PAPER}" stroke-width="2.5"/>
		<text x="${x + place.dx}" y="${above ? ly : ly + 4}" text-anchor="${place.anchor}" ${SANS} font-size="12.5" font-weight="500" fill="${INK}">${escapeXml(scene.turn.label)}</text>`;
	}).join("");

	const stripTop = 394;
	const stripHeight = 30;
	const strip = facts
		.map((scene, i) => {
			const x = sx(starts[i] ?? 0);
			const width = scene.eighths * unit;
			const parts = headingParts(scene.heading);
			const interior = parts.tag === "INT";
			const short = (SCENES[i]?.short ?? parts.place).replace(/^The /, "");
			return `<rect x="${x + 1}" y="${stripTop}" width="${width - 2}" height="${stripHeight}" rx="2" fill="${interior ? "#3a3a40" : "#ffffff"}" stroke="${interior ? "#3a3a40" : INK_2}" stroke-width="1"/>
			<text x="${x + 9}" y="${stripTop + 19.5}" ${SANS} font-size="12" font-weight="600" fill="${interior ? "#ffffff" : INK}">${i + 1}</text>
			<text x="${x + width - 8}" y="${stripTop + 19.5}" text-anchor="end" ${SANS} font-size="11.5" fill="${interior ? "#d8d8d4" : INK_2}">${eighthsLabel(scene.eighths)}</text>
			<text x="${x + 2}" y="${stripTop + stripHeight + 20}" ${SCRIPT_FONT} font-size="12.5" fill="${INK}">${escapeXml(short.toUpperCase())}</text>
			<text x="${x + 2}" y="${stripTop + stripHeight + 36}" ${SANS} font-size="11" fill="${MUTED}">${escapeXml(titleCase(parts.time))}</text>`;
		})
		.join("");

	const legendY = h - 20;
	const people = (["Nell", "August", "Tomas"] as CharacterName[])
		.map((who, i) => {
			const x = left + i * 74;
			return `<circle cx="${x + 5}" cy="${legendY - 4}" r="5" fill="${colourOf(who)}"/><text x="${x + 15}" y="${legendY}" ${SANS} font-size="12" fill="${INK_2}">${who}</text>`;
		})
		.join("");
	const legend = `${people}<text x="${left + 3 * 74}" y="${legendY}" ${SANS} font-size="12" fill="${MUTED}">whose turn it is</text>
	<rect x="${right - 176}" y="${legendY - 10}" width="16" height="11" rx="2" fill="#3a3a40"/><text x="${right - 154}" y="${legendY}" ${SANS} font-size="12" fill="${INK_2}">Interior</text>
	<rect x="${right - 92}" y="${legendY - 10}" width="16" height="11" rx="2" fill="#ffffff" stroke="${INK_2}"/><text x="${right - 70}" y="${legendY}" ${SANS} font-size="12" fill="${INK_2}">Exterior</text>`;

	const body = `
	<rect width="${w}" height="${h}" fill="${PAPER}"/>
	<text x="36" y="46" ${SANS} font-size="20" font-weight="600" fill="${INK}">Tension, page by page</text>
	<text x="36" y="70" ${SANS} font-size="13" fill="${MUTED}">${facts.length} scenes, ${eighthsLabel(total)} pages. Each scene is as wide as it is long.</text>
	${acts}
	${grid}
	${bounds}
	<path d="${area}" fill="${INK}" opacity="0.045"/>
	<path d="${line}" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
	${turns}
	${pages}
	${strip}
	<line x1="36" y1="${legendY - 26}" x2="${right}" y2="${legendY - 26}" stroke="${RULE}"/>
	${legend}`;
	return { name: "tension-chart", w, h, svg: svg(w, h, body) };
}

// One swatch per scene, the palette moving from grey dawn to brass, to the warm kitchen, to the
// night gallery, and back to a colder dawn with one warm spark in it.
export function colourScript(facts: SceneFacts[]): Picture {
	const w = 920;
	const h = 236;
	const left = 36;
	const gap = 10;
	const count = SCENES.length;
	const sw = (w - left * 2 - gap * (count - 1)) / count;
	const top = 68;
	const sh = 110;
	const accents: ((x: number, c: string) => string)[] = [
		(x, c) =>
			`<circle cx="${x + sw * 0.3}" cy="${top + sh * 0.6}" r="9" fill="${c}"/>`,
		(x, c) =>
			`<circle cx="${x + sw / 2}" cy="${top + sh * 0.45}" r="26" fill="${c}"/><circle cx="${x + sw / 2}" cy="${top + sh * 0.45}" r="12" fill="#fff1c4"/>`,
		(x, c) =>
			`<rect x="${x}" y="${top + sh * 0.46}" width="${sw}" height="3" fill="${c}"/>`,
		(x, c) =>
			`<rect x="${x + sw * 0.62}" y="${top + 12}" width="10" height="${sh * 0.44}" fill="${c}"/>`,
		(x, c) =>
			`<ellipse cx="${x + sw * 0.5}" cy="${top + sh * 0.7}" rx="${sw * 0.36}" ry="10" fill="${c}"/><rect x="${x + 10}" y="${top + 14}" width="18" height="24" fill="${c}" opacity="0.8"/>`,
		(x, c) =>
			`<path d="M${x + sw},${top + 18} L${x},${top + 34} L${x},${top + 62} Z" fill="${c}" opacity="0.85"/>`,
		(x, c) =>
			`<circle cx="${x + sw * 0.5}" cy="${top + 22}" r="4.5" fill="${c}"/>`,
	];
	const swatches = SCENES.map((scene, i) => {
		const x = left + i * (sw + gap);
		const [ground, middle, sky, light] = scene.palette;
		const parts = headingParts(facts[i]?.heading ?? "");
		return `<g clip-path="url(#s${i})">
			<rect x="${x}" y="${top}" width="${sw}" height="${sh}" fill="${sky}"/>
			<rect x="${x}" y="${top + sh * 0.52}" width="${sw}" height="${sh * 0.48}" fill="${middle}"/>
			<rect x="${x}" y="${top + sh * 0.76}" width="${sw}" height="${sh * 0.24}" fill="${ground}"/>
			${accents[i]?.(x, light) ?? ""}
		</g>
		<text x="${x}" y="${top + sh + 22}" ${SANS} font-size="12.5" font-weight="600" fill="${INK}">${i + 1}</text>
		<text x="${x + 16}" y="${top + sh + 22}" ${SCRIPT_FONT} font-size="12.5" fill="${INK}">${escapeXml((scene.short || parts.place).toUpperCase())}</text>
		<text x="${x}" y="${top + sh + 39}" ${SANS} font-size="11" fill="${MUTED}">${escapeXml(`${parts.tag === "INT" ? "Interior" : "Exterior"}, ${titleCase(parts.time).toLowerCase()}`)}</text>`;
	}).join("");
	const clips = SCENES.map(
		(_, i) =>
			`<clipPath id="s${i}"><rect x="${left + i * (sw + gap)}" y="${top}" width="${sw}" height="${sh}" rx="3"/></clipPath>`,
	).join("");
	const body = `
	<rect width="${w}" height="${h}" fill="${PAPER}"/>
	<text x="${left}" y="42" ${SANS} font-size="20" font-weight="600" fill="${INK}">Colour script</text>
	<text x="${w - left}" y="42" text-anchor="end" ${SANS} font-size="13" fill="${MUTED}">The only warm light is the lamp's, until the last shot.</text>
	${swatches}`;
	return { name: "colour-script", w, h, svg: svg(w, h, body, clips) };
}

// The three people and the light, with what passes between them in the script.
export function relationships(): Picture {
	const w = 440;
	const h = 430;
	const nodes = {
		August: { x: 220, y: 112 },
		Nell: { x: 88, y: 312 },
		Tomas: { x: 352, y: 312 },
		light: { x: 220, y: 238 },
	};
	const edge = (
		a: { x: number; y: number },
		b: { x: number; y: number },
		label: string,
		dashed: boolean,
		bend: number,
		ra = 34,
		rb = 34,
	) => {
		const dx = b.x - a.x;
		const dy = b.y - a.y;
		const length = Math.hypot(dx, dy);
		const ux = dx / length;
		const uy = dy / length;
		const start = { x: a.x + ux * ra, y: a.y + uy * ra };
		const end = { x: b.x - ux * rb, y: b.y - uy * rb };
		const control = {
			x: (start.x + end.x) / 2 - uy * bend,
			y: (start.y + end.y) / 2 + ux * bend,
		};
		const labelAt = {
			x: (start.x + end.x) / 4 + control.x / 2,
			y: (start.y + end.y) / 4 + control.y / 2,
		};
		const width = label.length * 6.2 + 14;
		return `<path d="M${start.x},${start.y} Q${control.x},${control.y} ${end.x},${end.y}" fill="none" stroke="${INK_2}" stroke-width="1.4" ${dashed ? 'stroke-dasharray="5 4"' : ""}/>
		<rect x="${labelAt.x - width / 2}" y="${labelAt.y - 10}" width="${width}" height="20" rx="10" fill="${PAPER}"/>
		<text x="${labelAt.x}" y="${labelAt.y + 4}" text-anchor="middle" ${SANS} font-size="11.5" fill="${INK}">${escapeXml(label)}</text>`;
	};
	const person = (who: CharacterName) => {
		const { x, y } = nodes[who];
		const colour = colourOf(who);
		return `<circle cx="${x}" cy="${y}" r="32" fill="${colour}" fill-opacity="0.16" stroke="${colour}" stroke-width="2"/>
		<text x="${x}" y="${y + 5}" text-anchor="middle" ${SANS} font-size="14" font-weight="600" fill="${INK}">${who}</text>`;
	};
	const { light } = nodes;
	const body = `
	<rect width="${w}" height="${h}" fill="${PAPER}"/>
	<text x="28" y="44" ${SANS} font-size="20" font-weight="600" fill="${INK}">Who is tied to whom</text>
	${edge(nodes.August, nodes.Nell, "kept the letter from her", true, 30)}
	${edge(nodes.Nell, nodes.Tomas, "carries his tripod", false, 34)}
	${edge(nodes.August, nodes.Tomas, "passes him the bread", false, -30)}
	${edge(nodes.August, light, "forty years", false, 0, 34, 34)}
	${edge(nodes.Nell, light, "left her", false, 0, 34, 34)}
	${edge(nodes.Tomas, light, "replaces her", false, 0, 34, 34)}
	<circle cx="${light.x}" cy="${light.y}" r="32" fill="${LAMP}" stroke="${REVISION.Goldenrod}" stroke-width="2"/>
	<text x="${light.x}" y="${light.y + 5}" text-anchor="middle" ${SANS} font-size="13" font-weight="600" fill="${INK}">The light</text>
	${person("August")}${person("Nell")}${person("Tomas")}
	<line x1="28" y1="${h - 30}" x2="52" y2="${h - 30}" stroke="${INK_2}" stroke-width="1.4"/>
	<text x="60" y="${h - 26}" ${SANS} font-size="12" fill="${INK_2}">said aloud</text>
	<line x1="146" y1="${h - 30}" x2="170" y2="${h - 30}" stroke="${INK_2}" stroke-width="1.4" stroke-dasharray="5 4"/>
	<text x="178" y="${h - 26}" ${SANS} font-size="12" fill="${INK_2}">never said</text>`;
	return { name: "relationships", w, h, svg: svg(w, h, body) };
}

// A plan of the point at low water: the rock and the tower, the cottage, the causeway to the
// mainland, how far the tide comes, where the light is seen from, and where each scene happens.
export function plan(): Picture {
	const w = 720;
	const h = 520;
	const tower = { x: 470, y: 168 };
	const marker = (n: string, x: number, y: number) =>
		`<circle cx="${x}" cy="${y}" r="10.5" fill="${INK}"/><text x="${x}" y="${y + 4.2}" text-anchor="middle" ${SANS} font-size="11.5" font-weight="600" fill="#ffffff">${n}</text>`;
	const label = (
		text: string,
		x: number,
		y: number,
		anchor = "start",
		colour = INK_2,
		weight = 400,
	) =>
		`<text x="${x}" y="${y}" text-anchor="${anchor}" ${SANS} font-size="12" font-weight="${weight}" fill="${colour}">${escapeXml(text)}</text>`;
	const polar = (radius: number, degrees: number) => {
		const a = (degrees * Math.PI) / 180;
		return {
			x: tower.x + radius * Math.cos(a),
			y: tower.y + radius * Math.sin(a),
		};
	};
	const from = 196;
	const to = 262;
	const fanEdge = polar(420, from);
	const fanEnd = polar(420, to);
	const fan = `M${tower.x},${tower.y} L${fanEdge.x},${fanEdge.y} A420,420 0 0 1 ${fanEnd.x},${fanEnd.y} Z`;
	const arcs = [140, 230, 320]
		.map((r) => {
			const a = polar(r, from);
			const b = polar(r, to);
			return `<path d="M${a.x},${a.y} A${r},${r} 0 0 1 ${b.x},${b.y}" fill="none" stroke="${REVISION.Goldenrod}" stroke-width="1.2" stroke-dasharray="1 5" stroke-linecap="round"/>`;
		})
		.join("");
	const shore = "M0,450 C120,430 260,410 380,412 C500,414 620,424 720,416";
	const lowWater =
		"M70,520 C96,392 150,318 260,280 C350,250 430,250 530,246 C610,244 670,262 720,300";
	const r = seeded(300);
	const stipple = Array.from({ length: 420 }, () => {
		const x = r() * w;
		const y = 240 + r() * 220;
		return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="0.9" fill="#bdb193"/>`;
	}).join("");
	const causeway = "M462,236 C450,290 424,330 394,366 C374,390 364,400 360,414";
	const body = `
	<rect width="${w}" height="${h}" fill="#e3e8e9"/>
	<path d="${fan}" fill="${LAMP}" opacity="0.32"/>
	${arcs}
	<path d="${lowWater} L720,520 Z" fill="#efe9da"/>
	<g clip-path="url(#flats)">${stipple}</g>
	<path d="${lowWater}" fill="none" stroke="#9fb0b6" stroke-width="1.2"/>
	<path d="${shore} L720,520 L0,520 Z" fill="#f7f4ec"/>
	<path d="${shore}" fill="none" stroke="${INK_2}" stroke-width="1.4"/>
	<path d="M0,466 C120,448 260,428 380,430 C500,432 620,442 720,434" fill="none" stroke="${RULE}"/>
	<path d="M0,482 C120,466 260,446 380,448 C500,450 620,460 720,452" fill="none" stroke="${RULE}"/>
	<path d="M410,210 C398,168 422,126 468,118 C518,110 558,138 554,180 C550,220 510,238 470,234 C438,232 418,226 410,210 Z" fill="#cfc8b6" stroke="${INK_2}" stroke-width="1.4"/>
	<path d="M426,204 C420,172 438,144 470,138 C508,132 534,154 532,182 C528,210 502,222 474,220 C448,218 432,216 426,204 Z" fill="none" stroke="#a79f8a"/>
	<path d="${causeway}" fill="none" stroke="#6f6a5e" stroke-width="9" stroke-linecap="round"/>
	<path d="${causeway}" fill="none" stroke="#efe9da" stroke-width="1.2" stroke-dasharray="3 5"/>
	<path d="M412,331 l10,-10 m-10,0 l10,10" stroke="${REVISION.Cherry}" stroke-width="2.2" stroke-linecap="round"/>
	<line x1="356" y1="416" x2="356" y2="398" stroke="${INK}" stroke-width="1.6"/>
	<rect x="352" y="392" width="8" height="8" fill="${INK}"/>
	<circle cx="${tower.x}" cy="${tower.y}" r="9" fill="#ffffff" stroke="${INK}" stroke-width="2"/>
	<circle cx="${tower.x}" cy="${tower.y}" r="3" fill="${INK}"/>
	<path d="M494,196 L512,186 L530,196 L530,212 L494,212 Z" fill="#ffffff" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
	<line x1="${tower.x}" y1="${tower.y - 9}" x2="${tower.x}" y2="96" stroke="${INK}" stroke-width="1"/>
	${marker("1", 418, 86)}${marker("2", 444, 86)}${marker("4", 470, 86)}${marker("6", 496, 86)}${marker("7", 522, 86)}
	${label("The tower", 540, 90, "start", INK, 600)}
	${marker("5", 546, 204)}
	${label("Cottage", 562, 208, "start", INK, 600)}
	${marker("3", 444, 318)}
	${label("The car goes in here", 460, 322)}
	${label("Causeway", 232, 326, "start", INK, 600)}
	${label("dry for about four hours", 232, 342)}
	${label("either side of low water", 232, 357)}
	${label("Proposed pole", 344, 384, "end", INK, 600)}
	${label("from the Board's letter", 344, 399, "end")}
	${label("Mainland", 36, 498, "start", INK, 600)}
	${label("Low water", 640, 286)}
	${label("High water", 640, 440)}
	${label("Sand at low water", 540, 350)}
	${label("Where the light is seen from", 150, 140, "start", REVISION.Goldenrod, 600)}
	<g transform="translate(672,58)">
		<path d="M0,-22 L7,6 L0,1 L-7,6 Z" fill="${INK}"/>
		<text x="0" y="22" text-anchor="middle" ${SANS} font-size="12" font-weight="600" fill="${INK}">N</text>
	</g>
	<g transform="translate(584,494)">
		<line x1="0" y1="0" x2="100" y2="0" stroke="${INK}" stroke-width="2"/>
		<line x1="0" y1="-5" x2="0" y2="5" stroke="${INK}" stroke-width="1.5"/>
		<line x1="50" y1="-4" x2="50" y2="4" stroke="${INK}" stroke-width="1.2"/>
		<line x1="100" y1="-5" x2="100" y2="5" stroke="${INK}" stroke-width="1.5"/>
		<text x="50" y="-10" text-anchor="middle" ${SANS} font-size="11" fill="${INK_2}">200 m</text>
	</g>
	<rect x="24" y="22" width="262" height="60" rx="4" fill="#ffffff" stroke="${RULE}"/>
	<text x="38" y="47" ${SANS} font-size="16" font-weight="600" fill="${INK}">Brannock Point at low water</text>
	<text x="38" y="67" ${SANS} font-size="12" fill="${MUTED}">Black circles are scenes in the script.</text>`;
	const defs = `<clipPath id="flats"><path d="${lowWater} L720,520 L0,520 Z"/></clipPath>`;
	return { name: "brannock-point-plan", w, h, svg: svg(w, h, body, defs) };
}
