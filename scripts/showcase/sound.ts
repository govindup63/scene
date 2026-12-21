// The sound on the board: a diaphone foghorn heard across water, made from tones and noise, so the
// sample project ships no recording. Two blasts, each ending in the drop in pitch a diaphone
// makes as its air runs out, over the wash of the sea, with an echo off the rock.
export function foghornWav(): Buffer {
	const rate = 22050;
	const seconds = 9;
	const samples = rate * seconds;
	const dry = new Float32Array(samples);
	const blasts = [
		{ start: 0.4, length: 3.2 },
		{ start: 5.4, length: 2.4 },
	];
	let noise = 7;
	let brown = 0;
	for (let i = 0; i < samples; i++) {
		const t = i / rate;
		noise = (noise * 16807) % 2147483647;
		brown = brown * 0.995 + (noise / 2147483647 - 0.5) * 0.08;
		// The sea: low noise that swells slowly.
		let value = brown * (0.5 + 0.35 * Math.sin(2 * Math.PI * 0.18 * t));
		for (const { start, length } of blasts) {
			const local = t - start;
			if (local < 0 || local > length + 0.5) continue;
			const attack = Math.min(1, local / 0.25);
			const tail = local > length ? 1 - (local - length) / 0.5 : 1;
			// The grunt: the last half second drops from 98 Hz towards 70 Hz.
			const drop = local > length - 0.5 ? (local - (length - 0.5)) / 1 : 0;
			const frequency = 98 - 28 * Math.min(1, drop);
			const phase = 2 * Math.PI * frequency * local;
			let tone = 0;
			for (let harmonic = 1; harmonic <= 6; harmonic++)
				tone += Math.sin(phase * harmonic) / harmonic ** 1.3;
			value += 0.42 * attack * Math.max(0, tail) * tone;
		}
		dry[i] = value;
	}
	// One echo off the rock, a little over half a second later.
	const delay = Math.round(rate * 0.62);
	const wet = new Float32Array(samples);
	let loudest = 0;
	for (let i = 0; i < samples; i++) {
		wet[i] = (dry[i] ?? 0) + 0.28 * (dry[i - delay] ?? 0);
		loudest = Math.max(loudest, Math.abs(wet[i] ?? 0));
	}
	const data = Buffer.alloc(samples * 2);
	for (let i = 0; i < samples; i++)
		data.writeInt16LE(Math.round(((wet[i] ?? 0) / loudest) * 28000), i * 2);
	const header = Buffer.alloc(44);
	header.write("RIFF", 0, "ascii");
	header.writeUInt32LE(36 + data.length, 4);
	header.write("WAVE", 8, "ascii");
	header.write("fmt ", 12, "ascii");
	header.writeUInt32LE(16, 16);
	header.writeUInt16LE(1, 20);
	header.writeUInt16LE(1, 22);
	header.writeUInt32LE(rate, 24);
	header.writeUInt32LE(rate * 2, 28);
	header.writeUInt16LE(2, 32);
	header.writeUInt16LE(16, 34);
	header.write("data", 36, "ascii");
	header.writeUInt32LE(data.length, 40);
	return Buffer.concat([header, data]);
}
