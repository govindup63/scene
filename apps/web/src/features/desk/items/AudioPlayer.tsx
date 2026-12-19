import {
	type KeyboardEvent,
	type PointerEvent,
	useEffect,
	useRef,
	useState,
} from "react";
import { api } from "../../../lib/api";
import {
	barCount,
	clampTime,
	formatTime,
	fractionAt,
	liveLevels,
	resamplePeaks,
	unwrapFraction,
} from "../audio";
import { useDesk } from "../context";
import type { FileDeskItem } from "../store";
import { decodePeaks } from "./audio-decode";

const BAR = 3;
const GAP = 2;
const STEP = 5;
const BIG_STEP = 15;
// Bar length, as a share of the longest a bar can be, while there is no waveform to draw.
const NEUTRAL = 0.16;
// The ring's inner edge and the play button, as shares of the circle's diameter.
const INNER = 0.25;
const BUTTON = 0.3;
// How far each frame moves the bars towards the live sound: lower is smoother.
const EASE = 0.3;

// Starting one player pauses whichever was playing.
let playing: HTMLAudioElement | null = null;

type Waveform =
	| { state: "ready"; peaks: number[]; duration?: number }
	| { state: "decoding" }
	| { state: "failed" };

// Saved peaks are used as they are. Otherwise the file is decoded here, and saved when this
// person can edit, so nobody has to decode it again.
function useWaveform(item: FileDeskItem): Waveform {
	const { store, canEdit } = useDesk();
	const hasSaved = item.peaks !== undefined;
	const [local, setLocal] = useState<Waveform>({ state: "decoding" });
	useEffect(() => {
		if (hasSaved) return;
		let live = true;
		void decodePeaks(api.files.url(item.fileId)).then((result) => {
			if (!live) return;
			if (!result) {
				setLocal({ state: "failed" });
				return;
			}
			setLocal({ state: "ready", ...result });
			if (canEdit) store.setAudioPeaks(item.id, result.peaks, result.duration);
		});
		return () => {
			live = false;
		};
	}, [hasSaved, item.fileId, item.id, canEdit, store]);
	if (item.peaks)
		return { state: "ready", peaks: item.peaks, duration: item.duration };
	return local;
}

function useSize<T extends HTMLElement>() {
	const ref = useRef<T>(null);
	const [size, setSize] = useState({ width: 0, height: 0 });
	useEffect(() => {
		const element = ref.current;
		if (!element) return;
		// Layout size, which board zoom does not change: the SVG scales with the zoom and stays sharp.
		const observer = new ResizeObserver(([entry]) => {
			if (!entry) return;
			const { width, height } = entry.contentRect;
			setSize({ width: Math.round(width), height: Math.round(height) });
		});
		observer.observe(element);
		return () => observer.disconnect();
	}, []);
	return [ref, size] as const;
}

function PlayIcon({ paused }: { paused: boolean }) {
	return (
		<svg viewBox="0 0 16 16" aria-hidden="true" className="h-[42%] w-[42%]">
			{paused ? (
				<path
					d="M5 3.2v9.6a.6.6 0 0 0 .9.5l7.6-4.8a.6.6 0 0 0 0-1L5.9 2.7a.6.6 0 0 0-.9.5Z"
					fill="currentColor"
				/>
			) : (
				<>
					<rect
						x="3.5"
						y="3"
						width="3"
						height="10"
						rx="1"
						fill="currentColor"
					/>
					<rect
						x="9.5"
						y="3"
						width="3"
						height="10"
						rx="1"
						fill="currentColor"
					/>
				</>
			)}
		</svg>
	);
}

interface Graph {
	context: AudioContext;
	analyser: AnalyserNode;
	bins: Uint8Array<ArrayBuffer>;
}

function prefersReducedMotion(): boolean {
	return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// The file name, the time, and a ring of bars around a play button. The bars are the sound's
// waveform going clockwise from twelve o'clock; while it plays they move with the live sound.
// The ring is a slider: click to jump, drag around it to scrub, arrow keys to step.
export function AudioPlayer({
	item,
	className = "",
}: {
	item: FileDeskItem;
	className?: string;
}) {
	const audioRef = useRef<HTMLAudioElement>(null);
	const graph = useRef<Graph | null>(null);
	const waveform = useWaveform(item);
	const [stage, size] = useSize<HTMLDivElement>();
	const [time, setTime] = useState(0);
	const [mediaDuration, setMediaDuration] = useState(Number.NaN);
	const [isPlaying, setIsPlaying] = useState(false);
	// While dragging around the ring: where the pointer is, and whether to play on release.
	const scrub = useRef<{ fraction: number; resume: boolean } | null>(null);
	const [scrubTime, setScrubTime] = useState<number | null>(null);
	const [hover, setHover] = useState<number | null>(null);
	// Bar lengths as last drawn, eased towards the live sound frame by frame.
	const live = useRef<number[]>([]);
	const [, setFrame] = useState(0);

	const duration = Number.isFinite(mediaDuration)
		? mediaDuration
		: waveform.state === "ready"
			? (waveform.duration ?? 0)
			: 0;
	const shown = scrubTime ?? time;
	const showPlaying = isPlaying || scrub.current?.resume === true;

	const diameter = Math.min(size.width, size.height);
	const centre = diameter / 2;
	const inner = diameter * INNER;
	const reach = Math.max(0, centre - 2 - inner);
	const count = barCount(2 * Math.PI * inner, BAR, GAP);
	const base =
		waveform.state === "ready"
			? resamplePeaks(waveform.peaks, count)
			: Array.from({ length: count }, () => NEUTRAL);
	const baseRef = useRef(base);
	baseRef.current = base;

	useEffect(() => {
		if (!isPlaying && live.current.length === 0) return;
		let frame = 0;
		const tick = () => {
			const audio = audioRef.current;
			const target = baseRef.current;
			const current = graph.current;
			let sound: number[] | null = null;
			let pulse = 0;
			if (isPlaying && current) {
				current.analyser.getByteFrequencyData(current.bins);
				sound = liveLevels(current.bins, target.length);
				pulse = sound.reduce((sum, level) => sum + level, 0) / sound.length;
			}
			const from =
				live.current.length === target.length ? live.current : target;
			let settled = true;
			live.current = target.map((peak, i) => {
				// The whole ring swells with the overall loudness; each bar adds its own band.
				const goal = sound
					? Math.min(1, peak * 0.5 + pulse * 0.35 + (sound[i] ?? 0) * 0.45)
					: peak;
				const next = (from[i] ?? peak) + (goal - (from[i] ?? peak)) * EASE;
				if (Math.abs(next - peak) > 0.005) settled = false;
				return next;
			});
			if (audio && isPlaying) setTime(audio.currentTime);
			setFrame((n) => n + 1);
			if (!isPlaying && settled) {
				live.current = [];
				return;
			}
			frame = requestAnimationFrame(tick);
		};
		frame = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(frame);
	}, [isPlaying]);

	// A detached audio element keeps playing, so a card that goes away stops its sound.
	useEffect(() => {
		const audio = audioRef.current;
		return () => {
			audio?.pause();
			if (playing === audio) playing = null;
			void graph.current?.context.close();
		};
	}, []);

	function seek(to: number) {
		const audio = audioRef.current;
		if (!audio) return;
		const next = clampTime(to, duration);
		audio.currentTime = next;
		setTime(next);
	}

	// The analyser is set up on the first play, from a click, so the browser lets the sound start.
	function listen(audio: HTMLAudioElement) {
		if (graph.current || prefersReducedMotion()) return;
		const context = new AudioContext();
		const analyser = context.createAnalyser();
		analyser.fftSize = 512;
		analyser.smoothingTimeConstant = 0.7;
		context.createMediaElementSource(audio).connect(analyser);
		analyser.connect(context.destination);
		graph.current = {
			context,
			analyser,
			bins: new Uint8Array(analyser.frequencyBinCount),
		};
	}

	function play() {
		const audio = audioRef.current;
		if (!audio) return;
		listen(audio);
		void graph.current?.context.resume();
		void audio.play();
	}

	function toggle() {
		const audio = audioRef.current;
		if (!audio) return;
		if (audio.paused) play();
		else audio.pause();
	}

	function pointerFraction(event: PointerEvent<HTMLDivElement>) {
		const rect = event.currentTarget.getBoundingClientRect();
		return fractionAt(
			event.clientX - (rect.left + rect.width / 2),
			event.clientY - (rect.top + rect.height / 2),
		);
	}

	function onPointerDown(event: PointerEvent<HTMLDivElement>) {
		if (event.button !== 0) return;
		const audio = audioRef.current;
		event.currentTarget.setPointerCapture(event.pointerId);
		const fraction = pointerFraction(event);
		scrub.current = { fraction, resume: audio ? !audio.paused : false };
		if (scrub.current.resume) audio?.pause();
		setScrubTime(clampTime(fraction * duration, duration));
		setHover(fraction);
	}

	function onPointerMove(event: PointerEvent<HTMLDivElement>) {
		const current = scrub.current;
		const fraction = current
			? unwrapFraction(current.fraction, pointerFraction(event))
			: pointerFraction(event);
		setHover(fraction);
		if (!current) return;
		current.fraction = fraction;
		setScrubTime(clampTime(fraction * duration, duration));
	}

	function endScrub() {
		const current = scrub.current;
		if (!current) return;
		scrub.current = null;
		seek(current.fraction * duration);
		setScrubTime(null);
		if (current.resume) play();
	}

	function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
		const now = audioRef.current?.currentTime ?? time;
		const step = event.shiftKey ? BIG_STEP : STEP;
		const targets: Record<string, number> = {
			ArrowLeft: now - step,
			ArrowDown: now - step,
			ArrowRight: now + step,
			ArrowUp: now + step,
			Home: 0,
			End: duration,
		};
		const target = targets[event.key];
		if (target === undefined) return;
		event.preventDefault();
		seek(target);
	}

	const levels = live.current.length === count ? live.current : base;
	const progress = duration > 0 ? shown / duration : 0;
	const left = (size.width - diameter) / 2;
	const top = (size.height - diameter) / 2;
	const point = (fraction: number, radius: number) => ({
		x: centre + radius * Math.sin(fraction * 2 * Math.PI),
		y: centre - radius * Math.cos(fraction * 2 * Math.PI),
	});
	const needle = (fraction: number) => {
		const from = point(fraction, inner - 5);
		const to = point(fraction, centre - 1);
		return `M${from.x} ${from.y}L${to.x} ${to.y}`;
	};
	const label = hover === null ? null : point(hover, centre - 8);

	return (
		<div className={`flex flex-col gap-2 ${className}`}>
			<div ref={stage} className="relative min-h-0 flex-1">
				<div
					role="slider"
					tabIndex={0}
					aria-label={`Position in ${item.fileName}`}
					aria-valuemin={0}
					aria-valuemax={Math.round(duration * 10) / 10}
					aria-valuenow={Math.round(shown * 10) / 10}
					aria-valuetext={`${formatTime(shown)} of ${formatTime(duration)}`}
					aria-busy={waveform.state === "decoding"}
					data-waveform={waveform.state}
					onPointerDown={onPointerDown}
					onPointerMove={onPointerMove}
					onPointerUp={endScrub}
					onPointerCancel={endScrub}
					onPointerLeave={() => {
						if (!scrub.current) setHover(null);
					}}
					onKeyDown={onKeyDown}
					style={{ left, top, width: diameter, height: diameter }}
					className="nodrag nopan nokey absolute cursor-pointer touch-none rounded-full select-none"
				>
					<svg width={diameter} height={diameter} aria-hidden="true">
						<circle
							cx={centre}
							cy={centre}
							r={Math.max(0, inner - 5)}
							fill="none"
							stroke="var(--color-rule)"
							strokeWidth={1}
						/>
						{levels.map((level, index) => {
							const fraction = (index + 0.5) / count;
							const length = Math.max(BAR, level * reach);
							return (
								<rect
									// biome-ignore lint/suspicious/noArrayIndexKey: bars are positions, not records
									key={index}
									x={centre - BAR / 2}
									y={centre - inner - length}
									width={BAR}
									height={length}
									rx={BAR / 2}
									transform={`rotate(${fraction * 360} ${centre} ${centre})`}
									fill={
										fraction <= progress
											? "var(--color-ink)"
											: "var(--color-muted)"
									}
									fillOpacity={fraction <= progress ? 1 : 0.35}
								/>
							);
						})}
						{hover !== null ? (
							<path
								d={needle(hover)}
								stroke="var(--color-ink)"
								strokeOpacity={0.35}
								strokeWidth={1}
							/>
						) : null}
						{shown > 0 || showPlaying ? (
							<path
								d={needle(progress)}
								stroke="var(--color-ink)"
								strokeWidth={1.5}
								strokeLinecap="round"
							/>
						) : null}
					</svg>
				</div>
				<button
					type="button"
					aria-label={
						showPlaying ? `Pause ${item.fileName}` : `Play ${item.fileName}`
					}
					onClick={toggle}
					style={{
						left: left + centre,
						top: top + centre,
						width: Math.max(28, diameter * BUTTON),
						height: Math.max(28, diameter * BUTTON),
					}}
					className="nodrag nopan nokey absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-ink text-on-ink shadow-raised transition-transform hover:scale-105 active:scale-95"
				>
					<PlayIcon paused={!showPlaying} />
				</button>
				{label && duration > 0 ? (
					<span
						aria-hidden="true"
						className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-control bg-ink px-1.5 text-small tabular-nums text-on-ink shadow-raised"
						style={{
							left: Math.min(size.width - 18, Math.max(18, left + label.x)),
							top: Math.min(size.height - 8, Math.max(8, top + label.y)),
						}}
					>
						{formatTime((hover ?? 0) * duration)}
					</span>
				) : null}
			</div>
			<div className="flex items-baseline gap-3">
				<p
					className="min-w-0 flex-1 truncate text-label text-ink"
					title={item.fileName}
				>
					{item.fileName}
				</p>
				<p className="shrink-0 text-small tabular-nums text-muted">
					<span className="text-ink-2">{formatTime(shown)}</span>
					<span aria-hidden="true"> / </span>
					<span className="sr-only"> of </span>
					{formatTime(duration)}
				</p>
			</div>
			{/* biome-ignore lint/a11y/useMediaCaption: writers' own voice memos have no captions */}
			<audio
				ref={audioRef}
				preload="metadata"
				src={api.files.url(item.fileId)}
				onLoadedMetadata={(event) =>
					setMediaDuration(event.currentTarget.duration)
				}
				onDurationChange={(event) =>
					setMediaDuration(event.currentTarget.duration)
				}
				onTimeUpdate={(event) => {
					if (!scrub.current) setTime(event.currentTarget.currentTime);
				}}
				onPlay={(event) => {
					const audio = event.currentTarget;
					if (playing && playing !== audio) playing.pause();
					playing = audio;
					setIsPlaying(true);
				}}
				onPause={(event) => {
					if (playing === event.currentTarget) playing = null;
					setIsPlaying(false);
				}}
				onEnded={(event) => setTime(event.currentTarget.duration)}
			/>
		</div>
	);
}
