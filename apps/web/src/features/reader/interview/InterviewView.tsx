import { FORMATS } from "@scene/script";
import { boardDocName } from "@scene/shared";
import { ArrowLeft } from "lucide-react";
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { revisionColor } from "../../../components/Avatar";
import { Button } from "../../../components/Button";
import { IconButton } from "../../../components/IconButton";
import { Skeleton } from "../../../components/Skeleton";
import { Busy } from "../../../components/ui";
import { useCollabDoc } from "../../../lib/collab";
import { useCharacters } from "../../characters/queries";
import { type BoardStore, createBoardStore } from "../../desk/store";
import { useProject } from "../../projects/ProjectContext";
import { AskField } from "../ask/AskField";
import { Question, ReaderLabel } from "../ask/Exchanges";
import { SENTENCES } from "../failures";
import { useOnline } from "../state";
import {
	type Built,
	type InterviewExchange,
	interviewFor,
	latestBuilt,
} from "./interview";
import { keepAsNote } from "./keep";
import { closeInterview } from "./store";

function plural(count: number, one: string, many: string): string {
	return `${count} ${count === 1 ? one : many}`;
}

// "From 4 notes and 37 lines": what the character's answers are built from.
export function builtLine(built: Built): string {
	const parts = [];
	if (built.notes > 0) parts.push(plural(built.notes, "note", "notes"));
	if (built.lines > 0) parts.push(plural(built.lines, "line", "lines"));
	return `From ${parts.join(" and ")}`;
}

// The character's board, opened in the background so an answer can be kept in their frame.
function CharacterBoard({
	boardId,
	onStore,
}: {
	boardId: string;
	onStore: (store: BoardStore | null) => void;
}) {
	const collab = useCollabDoc(boardDocName(boardId), { presence: false });
	const store = useMemo(() => createBoardStore(collab.doc), [collab.doc]);
	const synced = collab.status === "saved" || collab.status === "saving";
	useEffect(() => {
		onStore(synced ? store : null);
	}, [synced, store, onStore]);
	useEffect(() => () => onStore(null), [onStore]);
	return null;
}

const percent = (columns: number) => `${(columns / 60) * 100}%`;

// The answer set as script: the name as a cue and the answer as dialogue, in the project's
// format. The page's indents are halved, since at the page's own proportions the dialogue in a
// panel this narrow held about fifteen characters a line. It is in pencil: the Reader wrote it.
function ScriptAnswer({ name, answer }: { name: string; answer: string }) {
	const { project } = useProject();
	const { character, dialogue } = FORMATS[project.format].elements;
	const centred = character.align === "center";
	return (
		<div className="font-script text-body text-pencil">
			<p
				style={{
					marginLeft: centred ? undefined : percent(character.indent / 2),
					textAlign: centred ? "center" : undefined,
				}}
			>
				{name.toUpperCase()}
			</p>
			<p
				className="break-words whitespace-pre-line"
				style={{
					marginLeft: percent(dialogue.indent / 2),
					marginRight: percent(dialogue.indent / 2),
				}}
			>
				{answer}
			</p>
		</div>
	);
}

function Answer({
	exchange,
	name,
	canKeep,
	onKeep,
	onRetry,
}: {
	exchange: InterviewExchange;
	name: string;
	canKeep: boolean;
	onKeep: () => void;
	onRetry?: () => void;
}) {
	const reading = exchange.status === "reading";
	const answer = exchange.answer.trim();
	return (
		<article aria-label={`${name}'s answer`} className="flex flex-col gap-2">
			{reading ? (
				<p>
					<ReaderLabel reading />
				</p>
			) : null}
			{answer ? <ScriptAnswer name={name} answer={answer} /> : null}
			{exchange.status === "stopped" && !answer ? (
				<p className="text-small text-muted">Stopped before any words.</p>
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
			{exchange.status === "done" && answer && canKeep ? (
				// One button that changes, so focus stays on it once the note is kept.
				<Button
					variant="ghost"
					size="sm"
					className="-ml-2.5 self-start aria-disabled:cursor-default aria-disabled:text-muted aria-disabled:hover:bg-transparent"
					aria-disabled={exchange.kept || undefined}
					onClick={exchange.kept ? undefined : onKeep}
				>
					{exchange.kept ? "Kept as a note" : "Keep as a note"}
				</Button>
			) : null}
		</article>
	);
}

function announcement(
	exchange: InterviewExchange | undefined,
	name: string,
): string {
	if (!exchange) return "";
	if (exchange.status === "reading") return "The Reader is reading.";
	if (exchange.status === "done")
		return exchange.kept
			? `Kept as a note in ${name}'s frame.`
			: `${name} has answered.`;
	if (exchange.failure) return exchange.failure.sentence;
	return "";
}

// The Reader panel while it interviews a character: who, what the answers are built from, the
// questions and answers, and the field to ask the character.
export function InterviewView({
	characterId,
	onEscape,
}: {
	characterId: string;
	onEscape?: () => void;
}) {
	const { project, userId } = useProject();
	const characters = useCharacters(project.id);
	const character = characters.find((c) => c.id === characterId);
	const interview = interviewFor(userId, project.id, characterId);
	const state = useSyncExternalStore(interview.subscribe, interview.getState);
	const online = useOnline();
	const [draft, setDraft] = useState("");
	const [board, setBoard] = useState<BoardStore | null>(null);
	const [noFrame, setNoFrame] = useState(false);
	const fieldRef = useRef<HTMLTextAreaElement>(null);
	const scroller = useRef<HTMLDivElement>(null);
	const atBottom = useRef(true);
	const onStore = useCallback(
		(store: BoardStore | null) => setBoard(store),
		[],
	);

	useEffect(() => interview.reopen(), [interview]);
	useLayoutEffect(() => {
		const node = scroller.current;
		if (node && atBottom.current) node.scrollTop = node.scrollHeight;
	});

	const name = character?.name ?? "";
	const color = revisionColor(characterId);
	const built = latestBuilt(state.exchanges);
	const latest = state.exchanges.at(-1);

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			{character?.boardId ? (
				<CharacterBoard boardId={character.boardId} onStore={onStore} />
			) : null}
			<div className="flex shrink-0 flex-col gap-1 border-b border-rule px-4 py-3">
				<div className="-ml-2 flex min-w-0 items-center gap-1.5">
					<IconButton
						label="Back to the Reader"
						size="sm"
						icon={<ArrowLeft size={16} strokeWidth={1.5} />}
						onClick={() => closeInterview(project.id)}
					/>
					{character ? (
						// The name on the character's own paper, as on their frame's tab.
						<h3
							className="min-w-0 truncate rounded-control px-2 py-0.5 text-strong"
							style={{
								backgroundColor: `light-dark(color-mix(in srgb, ${color} 45%, var(--color-raised)), ${color})`,
								color: "light-dark(var(--color-ink), var(--color-on-ink))",
							}}
						>
							{name}
						</h3>
					) : (
						<Busy label="Opening the interview">
							<Skeleton className="h-4 w-24" />
						</Busy>
					)}
				</div>
				{character ? (
					<p className="text-small text-muted">
						{built
							? builtLine(built)
							: `${name} answers from the notes in their frame and the lines they speak.`}
					</p>
				) : null}
			</div>
			<div
				ref={scroller}
				onScroll={(event) => {
					const node = event.currentTarget;
					atBottom.current =
						node.scrollHeight - node.scrollTop - node.clientHeight < 24;
				}}
				className="min-h-0 flex-1 overflow-y-auto px-4 py-4"
			>
				<section aria-label="Interview" className="flex flex-col gap-6">
					{state.exchanges.map((exchange) => (
						<div key={exchange.id} className="flex flex-col gap-3">
							<Question text={exchange.question} />
							<Answer
								exchange={exchange}
								name={name}
								canKeep={board !== null}
								onRetry={
									exchange === latest ? () => interview.retry() : undefined
								}
								onKeep={() => {
									if (!board) return;
									const kept = keepAsNote(
										board,
										characterId,
										exchange.answer.trim(),
									);
									if (kept) interview.markKept(exchange.id);
									else setNoFrame(true);
								}}
							/>
						</div>
					))}
				</section>
				{noFrame ? (
					<p className="mt-4 text-body text-ink">
						{name} has no frame on the Desk to keep notes in.
					</p>
				) : null}
				<p role="status" className="sr-only">
					{announcement(latest, name)}
				</p>
			</div>
			{online ? null : (
				<p className="px-4 pt-3 text-body text-ink">{SENTENCES.offline}</p>
			)}
			{character && !state.nothing ? (
				<AskField
					value={draft}
					onChange={setDraft}
					onSend={(question) => interview.ask(question)}
					onStop={() => interview.stop()}
					busy={state.busy}
					disabled={!online}
					onEscape={onEscape}
					fieldRef={fieldRef}
					placeholder={`Ask ${name} a question`}
					label={`Ask ${name}`}
					className="border-t border-rule p-3"
				/>
			) : null}
		</div>
	);
}
