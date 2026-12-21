import {
	elementsToPm,
	linesPdfCannotDraw,
	type PmDoc,
	parseFountain,
	pmToElements,
	renderPdf,
	type Script,
	serializeFountain,
} from "@scene/script";
import type { Editor } from "@tiptap/core";
import { ChevronDown, Download, Glasses } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type * as Y from "yjs";
import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import {
	Menu,
	MenuContent,
	MenuItem,
	MenuSeparator,
	MenuTrigger,
} from "../../components/Menu";
import { useToast } from "../../components/toast";
import { ErrorText } from "../../components/ui";
import { api } from "../../lib/api";
import { useCollabDoc } from "../../lib/collab";
import { useProject } from "../projects/ProjectContext";
import { CoverageDialog } from "../reader/coverage/CoverageDialog";
import { useProjectReader } from "../reader/state";
import { usePageState } from "./context";
import { fragmentToPm, replaceFragment } from "./fragment";
import { readTitlePage, replaceTitlePage } from "./TitlePageEditor";
import { type UnprintableLines, UnprintableNotice } from "./unprintable";

// Every line of text the PDF would print: the title page's fields and each element.
function printedLines(script: Script): string[] {
	return [
		...Object.values(script.titlePage).flatMap((value) =>
			(value ?? "").split("\n"),
		),
		...script.elements.map((element) =>
			element.content.map((run) => run.text).join(""),
		),
	];
}

export function currentScript(editor: Editor, doc: Y.Doc): Script {
	return {
		titlePage: readTitlePage(doc),
		elements: pmToElements(editor.getJSON() as PmDoc),
	};
}

export function fileBase(name: string): string {
	return name.replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "script";
}

export function download(data: BlobPart, type: string, fileName: string) {
	const url = URL.createObjectURL(new Blob([data], { type }));
	const link = document.createElement("a");
	link.href = url;
	link.download = fileName;
	document.body.append(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadFountain(script: Script, projectName: string) {
	download(
		serializeFountain(script),
		"text/plain;charset=utf-8",
		`${fileBase(projectName)}.fountain`,
	);
}

// Off the Page there is no editor, so the script is opened in the background, read straight from
// the shared document once it has synced with the server, and written the same way on import.
function BackgroundScript({
	projectId,
	onSynced,
}: {
	projectId: string;
	onSynced: (doc: Y.Doc | null) => void;
}) {
	const collab = useCollabDoc(`script.${projectId}`, { presence: false });
	const synced = collab.status === "saved" || collab.status === "saving";
	useEffect(() => {
		if (!synced) return;
		onSynced(collab.doc);
		return () => onSynced(null);
	}, [synced, collab.doc, onSynced]);
	return null;
}

function readScript(doc: Y.Doc): Script {
	return {
		titlePage: readTitlePage(doc),
		elements: pmToElements(fragmentToPm(doc.getXmlFragment("content"))),
	};
}

export function ExportMenu() {
	const { project, can } = useProject();
	const { editor, doc } = usePageState();
	const toast = useToast();
	const fileInput = useRef<HTMLInputElement>(null);
	const [wantBackground, setWantBackground] = useState(false);
	const [background, setBackground] = useState<Y.Doc | null>(null);
	const [pending, setPending] = useState<{
		name: string;
		script: Script;
	} | null>(null);
	const [importError, setImportError] = useState<unknown>(null);
	const [exporting, setExporting] = useState(false);
	const [coverageOpen, setCoverageOpen] = useState(false);
	const [unprintable, setUnprintable] = useState<{
		script: Script;
		lines: UnprintableLines;
	} | null>(null);
	const { state: reader } = useProjectReader();

	const onPage = editor !== null && doc !== null;
	const ready = onPage || background !== null;
	const canImport = can("edit") && (onPage ? editor.isEditable : true);

	function script(): Script | null {
		if (editor && doc) return currentScript(editor, doc);
		if (background) return readScript(background);
		return null;
	}

	// Courier cannot draw every script, so the writer is told which lines would print as question
	// marks before the PDF is made, and chooses.
	async function exportPdf() {
		const current = script();
		if (!current) return;
		const lines = await linesPdfCannotDraw(printedLines(current));
		if (lines.length > 0) setUnprintable({ script: current, lines });
		else await makePdf(current);
	}

	async function makePdf(current: Script) {
		setExporting(true);
		try {
			const bytes = await renderPdf(current, project.format);
			download(
				bytes as Uint8Array<ArrayBuffer>,
				"application/pdf",
				`${fileBase(project.name)}.pdf`,
			);
		} catch {
			toast("Could not make the PDF. Try again.", "error");
		} finally {
			setExporting(false);
		}
	}

	function exportFountain() {
		const current = script();
		if (current) downloadFountain(current, project.name);
	}

	async function chooseFile(file: File) {
		setImportError(null);
		try {
			const parsed = parseFountain(await file.text());
			setPending({ name: file.name, script: parsed });
		} catch {
			toast(`Could not read ${file.name} as a Fountain file.`, "error");
		}
	}

	function replaceScript() {
		if (!pending) return;
		try {
			if (editor && doc) {
				editor.commands.setContent(elementsToPm(pending.script.elements));
				replaceTitlePage(doc, pending.script.titlePage);
			} else if (background) {
				replaceFragment(
					background.getXmlFragment("content"),
					elementsToPm(pending.script.elements),
				);
				replaceTitlePage(background, pending.script.titlePage);
			} else {
				return;
			}
			toast(`Imported ${pending.name}.`, "success");
			setPending(null);
		} catch (error) {
			setImportError(error);
		}
	}

	return (
		<>
			<Menu
				onOpenChange={(open) => {
					if (open && !onPage) setWantBackground(true);
				}}
			>
				<MenuTrigger asChild>
					<Button
						variant="ghost"
						size="sm"
						disabled={exporting}
						icon={<Download size={16} strokeWidth={1.5} />}
					>
						{exporting ? "Exporting…" : "Export"}
						<ChevronDown
							aria-hidden
							size={14}
							strokeWidth={1.5}
							className="-mr-1 text-muted"
						/>
					</Button>
				</MenuTrigger>
				<MenuContent className="min-w-56">
					<MenuItem disabled={!ready} onSelect={exportPdf}>
						Export PDF
					</MenuItem>
					<MenuItem disabled={!ready} onSelect={exportFountain}>
						Export Fountain
					</MenuItem>
					{canImport ? (
						<MenuItem
							disabled={!ready}
							onSelect={() => fileInput.current?.click()}
						>
							Import Fountain…
						</MenuItem>
					) : null}
					{reader?.canUse ? (
						<>
							<MenuSeparator />
							<MenuItem
								icon={<Glasses size={16} strokeWidth={1.5} />}
								onSelect={() => setCoverageOpen(true)}
							>
								Coverage
							</MenuItem>
						</>
					) : null}
					{can("download-archive") ? (
						<>
							<MenuSeparator />
							<MenuItem asChild>
								<a href={api.projects.archiveUrl(project.id)} download>
									Download project archive
								</a>
							</MenuItem>
						</>
					) : null}
				</MenuContent>
			</Menu>
			<CoverageDialog open={coverageOpen} onOpenChange={setCoverageOpen} />
			{wantBackground && !onPage ? (
				<BackgroundScript projectId={project.id} onSynced={setBackground} />
			) : null}
			<input
				ref={fileInput}
				type="file"
				accept=".fountain,.spmd,.txt,text/plain"
				className="hidden"
				aria-label="Fountain file to import"
				onChange={(event) => {
					const file = event.target.files?.[0];
					event.target.value = "";
					if (file) void chooseFile(file);
				}}
			/>
			<Dialog
				open={unprintable !== null}
				onOpenChange={(open) => {
					if (!open) setUnprintable(null);
				}}
				title="Some lines would print as question marks"
			>
				{unprintable ? (
					<UnprintableNotice
						lines={unprintable.lines}
						onCancel={() => setUnprintable(null)}
						onExport={() => {
							setUnprintable(null);
							void makePdf(unprintable.script);
						}}
					/>
				) : null}
			</Dialog>
			<Dialog
				open={pending !== null}
				onOpenChange={(open) => {
					if (!open) setPending(null);
				}}
				title="Replace the script?"
				description={
					<>
						Importing {pending?.name} replaces the whole script and its title
						page with the file's contents, for everyone in this project. Undo
						right after brings the old script text back, but not the old title
						page.
					</>
				}
			>
				<p className="text-ink-2">
					The file has {pending?.script.elements.length ?? 0} elements.
				</p>
				<ErrorText error={importError} />
				<div className="mt-6 flex justify-end gap-2">
					<Button variant="ghost" onClick={() => setPending(null)}>
						Cancel
					</Button>
					<Button variant="danger" onClick={replaceScript}>
						Replace script
					</Button>
				</div>
			</Dialog>
		</>
	);
}
