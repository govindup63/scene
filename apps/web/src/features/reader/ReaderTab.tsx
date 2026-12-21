import type { ProjectReaderState, ReaderAt } from "@scene/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Ellipsis, Plus } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "../../components/Button";
import { IconButton } from "../../components/IconButton";
import {
	Menu,
	MenuContent,
	MenuItem,
	MenuSeparator,
	MenuTrigger,
} from "../../components/Menu";
import { Skeleton } from "../../components/Skeleton";
import { Busy, ErrorText } from "../../components/ui";
import { useProject } from "../projects/ProjectContext";
import { AskField } from "./ask/AskField";
import { conversationFor } from "./ask/conversation";
import { Answer, Examples, Exchanges } from "./ask/Exchanges";
import { SENTENCES } from "./failures";
import { InterviewView } from "./interview/InterviewView";
import { useInterviewTarget } from "./interview/store";
import { DeskNotesLine, NotesSlot } from "./notes/NotesSlot";
import { requestAskFocus } from "./shortcut";
import {
	readerKeys,
	useOnline,
	useProjectReader,
	useSetReaderEnabled,
} from "./state";

const icon = { size: 16, strokeWidth: 1.5 } as const;

export function useConversation() {
	const { project, userId } = useProject();
	const conversation = conversationFor(userId, project.id);
	const state = useSyncExternalStore(
		conversation.subscribe,
		conversation.getState,
	);
	return { conversation, ...state };
}

// What the Reader tab says before it is on for this project: where the text would go, and for
// owners, the switch.
function TurnOn({ state }: { state: ProjectReaderState }) {
	const { role } = useProject();
	const turnOn = useSetReaderEnabled();
	if (role !== "owner") {
		return (
			<p className="px-4 py-6 text-body text-ink">
				The owner has not turned the Reader on.
			</p>
		);
	}
	return (
		<div className="flex flex-col items-start gap-4 px-4 py-6">
			<p className="text-body text-ink">
				Turning the Reader on sends this project's script and board text to{" "}
				{state.destination}.
			</p>
			<Button
				variant="primary"
				disabled={turnOn.isPending}
				onClick={() =>
					turnOn.mutate(true, { onSuccess: () => requestAskFocus() })
				}
			>
				Turn on the Reader for this project
			</Button>
			<ErrorText error={turnOn.error} />
		</div>
	);
}

// The panel header's actions on the Reader tab, once it is on: a new conversation, and a menu
// with the provider and model, and Turn off for owners.
export function ReaderActions() {
	const { project, role } = useProject();
	const { state } = useProjectReader();
	const { conversation, exchanges } = useConversation();
	const interviewing = useInterviewTarget(project.id) !== null;
	const turnOff = useSetReaderEnabled();
	if (!state?.enabled) return null;
	return (
		<div className="flex items-center gap-0.5">
			{exchanges.length > 0 && !interviewing ? (
				<IconButton
					label="New conversation"
					size="sm"
					icon={<Plus {...icon} />}
					onClick={() => {
						conversation.clear();
						requestAskFocus();
					}}
				/>
			) : null}
			<Menu>
				<MenuTrigger asChild>
					<IconButton
						label="Reader options"
						size="sm"
						icon={<Ellipsis {...icon} />}
					/>
				</MenuTrigger>
				<MenuContent className="w-64">
					<div className="flex flex-col gap-0.5 px-2.5 py-1.5">
						<span className="text-small text-muted">Model</span>
						<span className="text-label break-all text-ink">{state.model}</span>
						<span className="text-small text-muted">
							Through {state.providerLabel}
							{state.enabledBy
								? `. Turned on by ${state.enabledBy.name}.`
								: "."}
						</span>
					</div>
					{role === "owner" ? (
						<>
							<MenuSeparator />
							<MenuItem onSelect={() => turnOff.mutate(false)}>
								Turn off
							</MenuItem>
						</>
					) : null}
				</MenuContent>
			</Menu>
		</div>
	);
}

// The conversation and the ask field, pinned at the bottom.
function Ask({
	canUse,
	at,
	onEscape,
	latestOnly,
}: {
	canUse: boolean;
	at?: () => ReaderAt | undefined;
	onEscape?: () => void;
	latestOnly: boolean;
}) {
	const { conversation, exchanges, busy } = useConversation();
	const online = useOnline();
	const [draft, setDraft] = useState("");
	const fieldRef = useRef<HTMLTextAreaElement>(null);
	const latest = exchanges.at(-1);
	const retry = () => conversation.retry();
	const queryClient = useQueryClient();
	const { project } = useProject();
	const stale = latest?.failure?.stale === true;
	useEffect(() => {
		if (stale)
			queryClient.invalidateQueries({
				queryKey: readerKeys.project(project.id),
			});
	}, [stale, queryClient, project.id]);

	let body = null;
	if (latestOnly) {
		body = latest ? (
			<div className="max-h-[50dvh] overflow-y-auto px-4 pt-4">
				<Answer exchange={latest} onRetry={retry} />
			</div>
		) : null;
	} else if (exchanges.length > 0) {
		body = (
			<Exchanges exchanges={exchanges} onRetry={retry} className="px-4 py-4" />
		);
	} else if (canUse) {
		body = (
			<div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
				<Examples
					onChoose={(question) => {
						setDraft(question);
						fieldRef.current?.focus();
					}}
				/>
			</div>
		);
	} else {
		body = <div className="flex-1" />;
	}

	return (
		<>
			{body}
			{online ? null : (
				<p className="px-4 pt-3 text-body text-ink">{SENTENCES.offline}</p>
			)}
			{canUse ? (
				<AskField
					value={draft}
					onChange={setDraft}
					onSend={(question) => conversation.ask(question, at?.())}
					onStop={() => conversation.stop()}
					busy={busy}
					disabled={!online}
					onEscape={onEscape}
					fieldRef={fieldRef}
					className={latestOnly ? "p-3" : "border-t border-rule p-3"}
				/>
			) : (
				<p className="border-t border-rule px-4 py-3 text-small text-muted">
					Only editors and owners can ask the Reader.
				</p>
			)}
		</>
	);
}

// The Reader tab's body, in each state from DESIGN.md "Consent and state". `latestOnly` is the
// focus-mode field, which shows only the newest answer.
export function ReaderBody({
	at,
	onEscape,
	latestOnly = false,
	desk = false,
}: {
	at?: () => ReaderAt | undefined;
	onEscape?: () => void;
	latestOnly?: boolean;
	// On the Desk, where no script is open.
	desk?: boolean;
}) {
	const { project } = useProject();
	const { state } = useProjectReader();
	const interviewing = useInterviewTarget(project.id);
	if (!state) {
		return (
			<Busy
				label="Opening the Reader"
				className="flex flex-col gap-2 px-4 py-6"
			>
				<Skeleton className="h-3 w-4/5" />
				<Skeleton className="h-3 w-3/5" />
			</Busy>
		);
	}
	// Turned off, the Reader sends nothing, and the notes it already made stay readable.
	if (!state.enabled)
		return (
			<div className="flex min-h-0 flex-1 flex-col">
				{latestOnly ? null : desk ? <DeskNotesLine /> : <NotesSlot />}
				<TurnOn state={state} />
			</div>
		);
	if (interviewing && state.canUse && !latestOnly)
		return <InterviewView characterId={interviewing} onEscape={onEscape} />;
	return (
		<div className="flex min-h-0 flex-1 flex-col">
			{latestOnly ? null : desk ? <DeskNotesLine /> : <NotesSlot />}
			<Ask
				canUse={state.canUse}
				at={at}
				onEscape={onEscape}
				latestOnly={latestOnly}
			/>
		</div>
	);
}
