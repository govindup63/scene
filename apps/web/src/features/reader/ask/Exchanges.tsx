import type { ReaderRef, ReadSummary } from "@scene/shared";
import { Glasses } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef } from "react";
import { useNavigate } from "react-router";
import { Button } from "../../../components/Button";
import { usePageState } from "../../page/context";
import { useProject } from "../../projects/ProjectContext";
import type { Exchange, Segment } from "./conversation";
import { citeOnArrival, followScriptRef, useLineGone } from "./references";

export const EXAMPLE_QUESTIONS = [
	"Where was a character last seen?",
	"What does a character want?",
	"Is anything set up and never paid off?",
];

function plural(count: number, one: string, many: string): string {
	return `${count} ${count === 1 ? one : many}`;
}

// "Read the script, 112 pages, and 3 boards": what the Reader read, and nothing else.
export function readLine(read: ReadSummary): string {
	const parts = [`the script, ${plural(read.pages, "page", "pages")}`];
	if (read.boards > 0) parts.push(plural(read.boards, "board", "boards"));
	if (read.images > 0)
		parts.push(plural(read.images, "image description", "image descriptions"));
	if (read.transcripts > 0)
		parts.push(plural(read.transcripts, "transcript", "transcripts"));
	if (parts.length === 1) return `Read ${parts[0]}`;
	return `Read ${parts.slice(0, -1).join(", ")}, and ${parts.at(-1)}`;
}

// Text broken into paragraphs at blank lines, with references kept where they fell.
function paragraphs(answer: Segment[]): Segment[][] {
	const out: Segment[][] = [[]];
	for (const segment of answer) {
		if (segment.type === "ref") {
			out.at(-1)?.push(segment);
			continue;
		}
		segment.text.split(/\n{2,}/).forEach((part, index) => {
			if (index > 0) out.push([]);
			if (part) out.at(-1)?.push({ type: "text", text: part });
		});
	}
	return out.filter((paragraph) => paragraph.length > 0);
}

type Piece =
	| { type: "text"; text: string }
	| { type: "ref"; ref: ReaderRef; after: string };

// A full stop or a closing bracket right after a reference is drawn with it, so it cannot wrap
// onto a line of its own.
export function withTrailingPunctuation(paragraph: Segment[]): Piece[] {
	const out: Piece[] = [];
	for (const segment of paragraph) {
		const last = out.at(-1);
		if (segment.type === "text" && last?.type === "ref") {
			const marks = segment.text.match(/^[.,;:!?)\]'"’”…]+/)?.[0] ?? "";
			last.after = marks;
			const rest = segment.text.slice(marks.length);
			if (rest) out.push({ type: "text", text: rest });
			continue;
		}
		out.push(
			segment.type === "ref" ? { ...segment, after: "" } : { ...segment },
		);
	}
	return out;
}

const chip =
	"mx-0.5 inline-flex max-w-full cursor-pointer items-baseline rounded-control border border-rule-strong/50 px-1 align-baseline text-small text-ink hover:bg-ink/6 aria-disabled:cursor-default aria-disabled:text-muted aria-disabled:hover:bg-transparent";

function ScriptChip({
	reference,
}: {
	reference: Extract<ReaderRef, { kind: "script" }>;
}) {
	const { project } = useProject();
	const { editor, doc } = usePageState();
	const navigate = useNavigate();
	const gone = useLineGone(reference.anchor, doc, reference.quote);
	const noteId = useId();
	return (
		<button
			type="button"
			aria-label={reference.label}
			aria-disabled={gone || undefined}
			aria-describedby={gone ? noteId : undefined}
			className={`${chip} font-script`}
			onClick={() => {
				if (gone) return;
				if (editor && doc) {
					followScriptRef(editor, doc, reference.anchor, reference.quote);
					return;
				}
				citeOnArrival(reference.anchor, reference.quote);
				navigate(`/p/${project.id}/script`);
			}}
		>
			{reference.label}
			{gone ? (
				<>
					<span className="font-sans">, line gone</span>
					<span id={noteId} hidden>
						This line has been deleted.
					</span>
				</>
			) : null}
		</button>
	);
}

function BoardChip({
	reference,
}: {
	reference: Extract<ReaderRef, { kind: "board" }>;
}) {
	const { project } = useProject();
	const navigate = useNavigate();
	return (
		<button
			type="button"
			className={`${chip} truncate font-sans`}
			onClick={() =>
				navigate(
					`/p/${project.id}/desk/${reference.boardId}?focus=${reference.itemId}`,
				)
			}
		>
			{reference.label}
		</button>
	);
}

// A place the Reader relied on, in place in its answer. Activating it goes there.
export function ReferenceChip({ reference }: { reference: ReaderRef }) {
	return reference.kind === "script" ? (
		<ScriptChip reference={reference} />
	) : (
		<BoardChip reference={reference} />
	);
}

export function ReaderLabel({ reading }: { reading: boolean }) {
	return (
		<span className="flex items-center gap-1.5 text-label text-pencil">
			<Glasses aria-hidden size={16} strokeWidth={1.5} />
			{reading ? "Reading" : "Reader"}
		</span>
	);
}

export function Answer({
	exchange,
	onRetry,
}: {
	exchange: Exchange;
	// Only the latest answer can be tried again.
	onRetry?: () => void;
}) {
	const labelId = useId();
	const reading = exchange.status === "reading";
	const finished =
		exchange.status === "done" ||
		exchange.status === "stopped" ||
		exchange.status === "failed";
	return (
		<article aria-labelledby={labelId} className="flex flex-col gap-2">
			<p id={labelId}>
				<ReaderLabel reading={reading} />
			</p>
			{paragraphs(exchange.answer).map((paragraph, index) => (
				<p
					// Paragraphs only ever grow at the end while an answer arrives.
					// biome-ignore lint/suspicious/noArrayIndexKey: see above
					key={index}
					className="text-body break-words whitespace-pre-line text-ink"
				>
					{withTrailingPunctuation(paragraph).map((piece, at) =>
						piece.type === "text" ? (
							piece.text
						) : piece.after ? (
							// biome-ignore lint/suspicious/noArrayIndexKey: references have no id of their own
							<span key={at} className="whitespace-nowrap">
								<ReferenceChip reference={piece.ref} />
								{piece.after}
							</span>
						) : (
							// biome-ignore lint/suspicious/noArrayIndexKey: references have no id of their own
							<ReferenceChip key={at} reference={piece.ref} />
						),
					)}
				</p>
			))}
			{exchange.status === "stopped" && exchange.answer.length === 0 ? (
				<p className="text-small text-muted">Stopped before any words.</p>
			) : null}
			{exchange.read?.left_out && finished ? (
				<p className="text-body text-ink">{exchange.read.left_out}</p>
			) : null}
			{exchange.failure ? (
				<div className="flex flex-col items-start gap-1">
					<p className="text-body text-ink">{exchange.failure.sentence}</p>
					{exchange.failure.retry && onRetry ? (
						<Button
							variant="ghost"
							size="sm"
							className="-ml-2.5"
							onClick={onRetry}
						>
							Try again
						</Button>
					) : null}
				</div>
			) : null}
			{exchange.read && finished && !exchange.failure ? (
				<p className="text-small text-muted">{readLine(exchange.read)}</p>
			) : null}
		</article>
	);
}

export function Question({ text }: { text: string }) {
	return (
		<p className="rounded-card border border-rule px-3 py-2 text-body break-words whitespace-pre-wrap text-ink">
			<span className="sr-only">You asked: </span>
			{text}
		</p>
	);
}

function announcement(exchange: Exchange | undefined): string {
	if (!exchange) return "";
	if (exchange.status === "reading") return "The Reader is reading.";
	if (exchange.status === "done") return "The Reader has answered.";
	if (exchange.failure) return exchange.failure.sentence;
	return "";
}

// The questions and answers so far, kept scrolled to the newest while it is being written,
// unless the writer has scrolled up to read.
export function Exchanges({
	exchanges,
	onRetry,
	className = "",
}: {
	exchanges: Exchange[];
	onRetry: () => void;
	className?: string;
}) {
	const scroller = useRef<HTMLDivElement>(null);
	const content = useRef<HTMLElement>(null);
	const atBottom = useRef(true);
	useLayoutEffect(() => {
		const node = scroller.current;
		if (node && atBottom.current) node.scrollTop = node.scrollHeight;
	});
	// Text wraps again when fonts arrive, and the panel settles to its height, after the effect
	// above has run.
	useEffect(() => {
		const node = scroller.current;
		if (!node || !content.current || typeof ResizeObserver === "undefined")
			return;
		const observer = new ResizeObserver(() => {
			if (atBottom.current) node.scrollTop = node.scrollHeight;
		});
		observer.observe(content.current);
		observer.observe(node);
		return () => observer.disconnect();
	}, []);
	const latest = exchanges.at(-1);
	return (
		<div
			ref={scroller}
			onScroll={(event) => {
				const node = event.currentTarget;
				atBottom.current =
					node.scrollHeight - node.scrollTop - node.clientHeight < 24;
			}}
			className={`relative min-h-0 flex-1 overflow-y-auto ${className}`}
		>
			<section
				ref={content}
				aria-label="Conversation"
				className="flex flex-col gap-6"
			>
				{exchanges.map((exchange) => (
					<div key={exchange.id} className="flex flex-col gap-3">
						<Question text={exchange.question} />
						<Answer
							exchange={exchange}
							onRetry={exchange === latest ? onRetry : undefined}
						/>
					</div>
				))}
			</section>
			<p role="status" className="sr-only">
				{announcement(latest)}
			</p>
		</div>
	);
}

export function Examples({
	onChoose,
}: {
	onChoose: (question: string) => void;
}) {
	return (
		<div className="flex flex-col items-start gap-1">
			<p className="mb-1 text-small text-muted">
				Ask about the script and the Desk. For example:
			</p>
			{EXAMPLE_QUESTIONS.map((question) => (
				<Button
					key={question}
					variant="ghost"
					size="sm"
					className="-ml-2.5 h-auto min-h-7 py-1 text-left whitespace-normal"
					onClick={() => onChoose(question)}
				>
					{question}
				</Button>
			))}
		</div>
	);
}
