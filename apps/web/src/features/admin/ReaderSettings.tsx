import type {
	AdminReaderSettings,
	ReaderConnectionTest,
	ReaderKind,
	UpdateReaderSettingsRequest,
} from "@scene/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router";
import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { Field } from "../../components/Field";
import { Skeleton } from "../../components/Skeleton";
import { useToast } from "../../components/toast";
import { Busy, ErrorText, formatDate } from "../../components/ui";
import { api } from "../../lib/api";
import { readerKeys } from "../reader/state";

const KINDS: { value: ReaderKind; label: string; description: string }[] = [
	{
		value: "openrouter",
		label: "OpenRouter",
		description:
			"Hosted. One key gives a choice of models from many providers.",
	},
	{
		value: "openai_compatible",
		label: "A model at your own address",
		description:
			"Any server that speaks the OpenAI-compatible chat protocol, such as one running on your own machine.",
	},
	{
		value: "scripted",
		label: "Scripted (for tests)",
		description:
			"Fixed answers with no network, for Scene's own tests. Only offered when the server runs them.",
	},
];

const number = new Intl.NumberFormat();

function useSaveReader() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (settings: UpdateReaderSettingsRequest) =>
			api.reader.admin.update(settings),
		onSuccess: (updated) => {
			queryClient.setQueryData(readerKeys.admin, updated);
			queryClient.invalidateQueries({ queryKey: readerKeys.adminModels });
			queryClient.invalidateQueries({ queryKey: readerKeys.instance });
		},
	});
}

function TestResult({ result }: { result: { ok: boolean; message: string } }) {
	return (
		<p className="inline-flex items-center gap-1.5 text-body text-ink">
			<span
				aria-hidden
				className={`size-1.5 shrink-0 rounded-full ${result.ok ? "bg-ok" : "bg-danger"}`}
			/>
			{result.message}
		</p>
	);
}

function Connection({
	saved,
	onSaved,
}: {
	saved: AdminReaderSettings;
	onSaved: () => void;
}) {
	const save = useSaveReader();
	const toast = useToast();
	const [kind, setKind] = useState<ReaderKind | null>(saved.kind);
	const [baseUrl, setBaseUrl] = useState(saved.baseUrl ?? "");
	// Write-only: the saved key never comes back from the server, and what is typed here is
	// cleared once it is saved.
	const [apiKey, setApiKey] = useState("");
	const [disconnecting, setDisconnecting] = useState(false);
	const kinds = KINDS.filter(
		(option) =>
			option.value !== "scripted" ||
			saved.scriptedAllowed ||
			saved.kind === "scripted",
	);
	const keySaved =
		saved.keyLast4 !== null && kind === saved.kind && !saved.keyUnreadable;

	function submit(event: FormEvent) {
		event.preventDefault();
		if (!kind) return;
		const settings: UpdateReaderSettingsRequest = { kind };
		if (kind === "openai_compatible") settings.baseUrl = baseUrl.trim();
		if (apiKey.trim()) settings.apiKey = apiKey.trim();
		save.mutate(settings, {
			onSuccess: () => {
				setApiKey("");
				toast("Connection saved.", "success");
				onSaved();
			},
		});
	}

	let keyHint = "Stored encrypted. It is never shown again, here or anywhere.";
	if (keySaved)
		keyHint = `Saved, ending ${saved.keyLast4}. Type a new key to replace it.`;
	else if (kind === "openai_compatible")
		keyHint = "Optional. Leave it empty if your server needs none.";

	return (
		<form onSubmit={submit} className="flex flex-col gap-6">
			{saved.keyUnreadable ? (
				<p role="alert" className="text-body text-danger">
					The saved key can no longer be read, because the instance secret
					(AUTH_SECRET) has changed. Enter the key again and save.
				</p>
			) : null}
			<fieldset className="flex flex-col gap-2">
				<legend className="mb-1.5 text-label text-ink">Provider</legend>
				{kinds.map((option) => (
					<label key={option.value} className="choice-card">
						<input
							type="radio"
							name="readerKind"
							value={option.value}
							checked={kind === option.value}
							onChange={() => setKind(option.value)}
						/>
						<span className="flex flex-col">
							<span className="text-label text-ink">{option.label}</span>
							<span className="text-small text-muted">
								{option.description}
							</span>
						</span>
					</label>
				))}
			</fieldset>
			{kind === "openai_compatible" ? (
				<Field
					label="Address"
					type="url"
					required
					placeholder="http://192.168.1.20:11434/v1"
					value={baseUrl}
					onChange={(event) => setBaseUrl(event.target.value)}
					hint="The base address of the server's OpenAI-compatible API."
					className="max-w-md"
				/>
			) : null}
			{kind && kind !== "scripted" ? (
				<Field
					label="API key"
					type="password"
					autoComplete="off"
					spellCheck={false}
					placeholder={keySaved ? `Saved, ending ${saved.keyLast4}` : undefined}
					value={apiKey}
					onChange={(event) => setApiKey(event.target.value)}
					hint={keyHint}
					className="max-w-md"
				/>
			) : null}
			<ErrorText error={save.error} />
			<div className="flex items-center gap-2">
				<Button
					type="submit"
					variant="primary"
					disabled={!kind || save.isPending}
				>
					Save connection
				</Button>
				{saved.kind ? (
					<Button variant="ghost" onClick={() => setDisconnecting(true)}>
						Disconnect
					</Button>
				) : null}
			</div>
			<Dialog
				open={disconnecting}
				onOpenChange={setDisconnecting}
				title="Disconnect the model?"
				description="The saved key is deleted, and the Reader stops for every project until a model is connected again."
			>
				<div className="flex justify-end gap-2">
					<Button onClick={() => setDisconnecting(false)}>Cancel</Button>
					<Button
						variant="danger"
						disabled={save.isPending}
						onClick={() =>
							save.mutate(
								{ kind: null },
								{
									onSuccess: () => {
										setDisconnecting(false);
										setKind(null);
										setBaseUrl("");
									},
								},
							)
						}
					>
						Disconnect
					</Button>
				</div>
			</Dialog>
		</form>
	);
}

function ModelPicker({
	saved,
	onSaved,
}: {
	saved: AdminReaderSettings & { kind: ReaderKind };
	onSaved: () => void;
}) {
	const save = useSaveReader();
	const models = useQuery({
		queryKey: readerKeys.adminModels,
		queryFn: api.reader.admin.models,
		retry: false,
	});
	const [search, setSearch] = useState("");
	const [model, setModel] = useState(saved.model);
	const [transcription, setTranscription] = useState(
		saved.transcriptionModel ?? "",
	);
	const shown = useMemo(() => {
		const words = search.toLowerCase().split(/\s+/).filter(Boolean);
		return (models.data ?? []).filter((option) => {
			const text = `${option.name} ${option.id}`.toLowerCase();
			return words.every((word) => text.includes(word));
		});
	}, [models.data, search]);
	const audio = (models.data ?? []).filter((option) => option.acceptsAudio);
	const chosen = models.data?.find((option) => option.id === model);

	function submit(event: FormEvent) {
		event.preventDefault();
		if (!model) return;
		save.mutate(
			{
				kind: saved.kind,
				model,
				transcriptionModel: transcription || null,
			},
			{ onSuccess: onSaved },
		);
	}

	return (
		<form onSubmit={submit} className="flex flex-col gap-6">
			<div className="flex flex-col gap-1.5">
				<Field
					label="Search models"
					type="search"
					value={search}
					onChange={(event) => setSearch(event.target.value)}
					className="max-w-md"
				/>
				{models.isPending ? (
					<Busy label="Loading models" className="flex max-w-md flex-col gap-1">
						<Skeleton className="h-10" />
						<Skeleton className="h-10" />
						<Skeleton className="h-10" />
					</Busy>
				) : null}
				<ErrorText error={models.error} />
				{models.data ? (
					<div
						role="radiogroup"
						aria-label="Model"
						className="flex max-h-72 max-w-md flex-col overflow-y-auto rounded-card border border-rule-strong bg-raised p-1"
					>
						{shown.length === 0 ? (
							<p className="px-2.5 py-2 text-body text-muted">
								No model matches.
							</p>
						) : null}
						{shown.map((option) => (
							<label
								key={option.id}
								className="flex cursor-pointer items-start gap-2.5 rounded-control px-2.5 py-1.5 hover:bg-ink/6 has-checked:bg-ink/10 has-focus-visible:outline-2 has-focus-visible:outline-ink"
							>
								<input
									type="radio"
									name="readerModel"
									value={option.id}
									checked={model === option.id}
									onChange={() => setModel(option.id)}
									className="mt-1 accent-ink focus-visible:outline-none"
								/>
								<span className="flex min-w-0 flex-col">
									<span className="text-label text-ink">{option.name}</span>
									<span className="truncate text-small text-muted">
										{option.id}
										{option.contextLength
											? `, reads ${number.format(option.contextLength)} tokens`
											: ""}
									</span>
								</span>
							</label>
						))}
					</div>
				) : null}
				{chosen?.acceptsImages === false ? (
					<p className="max-w-md text-small text-ink-2">
						This model cannot read images, so the Reader does not offer Describe
						on the Desk.
					</p>
				) : null}
				<p className="max-w-md text-small text-muted">
					Scene's quality targets are measured with a current Claude model.
					Smaller or local models may fall short of them.
				</p>
			</div>
			<div className="flex max-w-md flex-col gap-1.5">
				<label htmlFor="reader-transcription" className="text-label text-ink">
					Transcription model (optional)
				</label>
				<select
					id="reader-transcription"
					value={transcription}
					onChange={(event) => setTranscription(event.target.value)}
					className="field-control"
				>
					<option value="">None</option>
					{audio.map((option) => (
						<option key={option.id} value={option.id}>
							{option.name}
						</option>
					))}
				</select>
				<p className="text-small text-muted">
					Lets writers turn voice memos on the Desk into text. Only models that
					take audio are listed.
				</p>
			</div>
			<ErrorText error={save.error} />
			<div>
				<Button
					type="submit"
					variant="primary"
					disabled={!model || save.isPending}
				>
					Save model
				</Button>
			</div>
		</form>
	);
}

function Usage({ saved }: { saved: AdminReaderSettings }) {
	const save = useSaveReader();
	const toast = useToast();
	const usage = useQuery({
		queryKey: readerKeys.adminUsage,
		queryFn: api.reader.admin.usage,
	});
	const [limit, setLimit] = useState(
		saved.monthlyTokenLimit === null ? "" : String(saved.monthlyTokenLimit),
	);
	const month = new Date().toISOString().slice(0, 7);
	const current = usage.data?.find((entry) => entry.month === month);
	const tokens = current ? current.inputTokens + current.outputTokens : 0;
	const requests = current?.requests ?? 0;
	const value = Number(limit);
	const valid = limit.trim() === "" || (Number.isInteger(value) && value > 0);

	function submit(event: FormEvent) {
		event.preventDefault();
		if (!valid) return;
		save.mutate(
			{
				kind: saved.kind,
				monthlyTokenLimit: limit.trim() === "" ? null : value,
			},
			{ onSuccess: () => toast("Limit saved.", "success") },
		);
	}

	return (
		<form onSubmit={submit} className="flex flex-col gap-4">
			<div className="flex flex-col gap-0.5">
				<span className="text-label text-ink">This month</span>
				{usage.isPending ? (
					<Busy label="Loading use">
						<Skeleton className="h-4 w-56" />
					</Busy>
				) : (
					<p className="text-body text-ink-2 tabular-nums">
						{number.format(tokens)} tokens in {number.format(requests)}{" "}
						{requests === 1 ? "request" : "requests"}
						{saved.monthlyTokenLimit
							? `, of a limit of ${number.format(saved.monthlyTokenLimit)}`
							: ""}
					</p>
				)}
				<ErrorText error={usage.error} />
			</div>
			<Field
				label="Monthly limit (tokens)"
				type="number"
				min="1"
				step="1"
				inputMode="numeric"
				value={limit}
				onChange={(event) => setLimit(event.target.value)}
				error={
					valid
						? undefined
						: "Give a whole number of tokens, or leave it empty."
				}
				hint="Leave it empty for no limit. Once it is reached the Reader stops for everyone until next month."
				className="max-w-xs"
			/>
			<ErrorText error={save.error} />
			<div>
				<Button type="submit" disabled={!valid || save.isPending}>
					Save limit
				</Button>
			</div>
		</form>
	);
}

function TestConnection({
	saved,
	result,
	onTest,
	pending,
	error,
}: {
	saved: AdminReaderSettings;
	result: ReaderConnectionTest | null;
	onTest: () => void;
	pending: boolean;
	error: unknown;
}) {
	const shown = result ?? saved.lastTest;
	return (
		<div className="flex flex-col items-start gap-2">
			<Button disabled={pending || !saved.model} onClick={onTest}>
				{pending ? "Testing" : "Test connection"}
			</Button>
			<div role="status" className="flex flex-col gap-0.5">
				{shown && !pending ? <TestResult result={shown} /> : null}
				{!result && saved.lastTest ? (
					<p className="text-small text-muted">
						Last tested {formatDate(saved.lastTest.at)}.
					</p>
				) : null}
			</div>
			<ErrorText error={error} />
		</div>
	);
}

// The Reader's connection to a model, for the whole instance (DESIGN.md, The Reader, Consent
// and state).
export function ReaderSettings() {
	const query = useQuery({
		queryKey: readerKeys.admin,
		queryFn: api.reader.admin.get,
	});
	const test = useMutation({ mutationFn: api.reader.admin.test });
	const location = useLocation();
	const section = useRef<HTMLElement>(null);
	const loaded = query.data !== undefined;

	// The admin popover in a project links here.
	useEffect(() => {
		if (loaded && location.hash === "#reader")
			section.current?.scrollIntoView?.({ block: "start" });
	}, [loaded, location.hash]);

	const saved = query.data;
	// A new connection or model is tested at once, so the admin sees whether it works.
	const testAfterSave = () => {
		test.reset();
		test.mutate();
	};

	return (
		<section
			ref={section}
			id="reader"
			aria-labelledby="reader-heading"
			className="mt-16 scroll-mt-16 border-t border-rule pt-8"
		>
			<h2 id="reader-heading" className="text-title">
				Reader
			</h2>
			<p className="mt-2 max-w-xl text-ink-2">
				Connect a model so writers can ask the Reader about their work. Nothing
				is sent until a project's owner turns the Reader on for that project.
			</p>
			{query.isPending ? (
				<Busy
					label="Loading the Reader's settings"
					className="mt-6 flex max-w-xl flex-col gap-2"
				>
					<Skeleton className="h-4 w-16" />
					<Skeleton className="h-14" />
					<Skeleton className="h-14" />
				</Busy>
			) : null}
			<ErrorText error={query.error} />
			{saved ? (
				<div className="mt-6 flex max-w-xl flex-col gap-10">
					<Connection
						key={`${saved.kind}`}
						saved={saved}
						onSaved={() => {
							if (saved.model) testAfterSave();
						}}
					/>
					{saved.kind ? (
						<div className="flex flex-col gap-4 border-t border-rule pt-8">
							<h3 className="text-strong text-ink">Model</h3>
							<ModelPicker
								saved={{ ...saved, kind: saved.kind }}
								onSaved={testAfterSave}
							/>
							<TestConnection
								saved={saved}
								result={test.data ?? null}
								onTest={() => test.mutate()}
								pending={test.isPending}
								error={test.error}
							/>
						</div>
					) : null}
					<div className="flex flex-col gap-4 border-t border-rule pt-8">
						<h3 className="text-strong text-ink">Use</h3>
						<Usage key={saved.monthlyTokenLimit ?? "none"} saved={saved} />
					</div>
				</div>
			) : null}
		</section>
	);
}
