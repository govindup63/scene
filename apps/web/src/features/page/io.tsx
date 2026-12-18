import * as Menu from "@radix-ui/react-dropdown-menu";
import {
	elementsToPm,
	type PmDoc,
	parseFountain,
	pmToElements,
	renderPdf,
	type Script,
	serializeFountain,
} from "@scene/script";
import type { Editor } from "@tiptap/core";
import { useRef, useState } from "react";
import type * as Y from "yjs";
import { useToast } from "../../components/toast";
import { Button, ErrorText, Modal } from "../../components/ui";
import { api } from "../../lib/api";
import { useProject } from "../projects/ProjectContext";
import { usePageState } from "./context";
import { readTitlePage, replaceTitlePage } from "./TitlePageEditor";

export function currentScript(editor: Editor, doc: Y.Doc): Script {
	return {
		titlePage: readTitlePage(doc),
		elements: pmToElements(editor.getJSON() as PmDoc),
	};
}

function fileBase(name: string): string {
	return name.replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "script";
}

function download(data: BlobPart, type: string, fileName: string) {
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

const itemClass =
	"cursor-pointer rounded px-3 py-2 text-sm text-ink outline-none data-highlighted:bg-accent-soft data-disabled:cursor-default data-disabled:opacity-50";

export function ExportMenu() {
	const { project, can } = useProject();
	const { editor, doc } = usePageState();
	const toast = useToast();
	const fileInput = useRef<HTMLInputElement>(null);
	const [pending, setPending] = useState<{
		name: string;
		script: Script;
	} | null>(null);
	const [importError, setImportError] = useState<unknown>(null);
	const [exporting, setExporting] = useState(false);

	if (!editor || !doc) return null;
	const canImport = can("edit") && editor.isEditable;

	async function exportPdf() {
		if (!editor || !doc) return;
		setExporting(true);
		try {
			const bytes = await renderPdf(currentScript(editor, doc), project.format);
			download(
				bytes as Uint8Array<ArrayBuffer>,
				"application/pdf",
				`${fileBase(project.name)}.pdf`,
			);
		} catch {
			toast("Could not make the PDF. Try again.");
		} finally {
			setExporting(false);
		}
	}

	async function chooseFile(file: File) {
		setImportError(null);
		try {
			const script = parseFountain(await file.text());
			setPending({ name: file.name, script });
		} catch {
			toast(`Could not read ${file.name} as a Fountain file.`);
		}
	}

	function replaceScript() {
		if (!editor || !doc || !pending) return;
		try {
			editor.commands.setContent(elementsToPm(pending.script.elements));
			replaceTitlePage(doc, pending.script.titlePage);
			toast(`Imported ${pending.name}.`);
			setPending(null);
		} catch (error) {
			setImportError(error);
		}
	}

	return (
		<>
			<Menu.Root>
				<Menu.Trigger asChild>
					<Button variant="quiet" disabled={exporting}>
						{exporting ? "Exporting…" : "Export"}
					</Button>
				</Menu.Trigger>
				<Menu.Portal>
					<Menu.Content
						align="end"
						sideOffset={6}
						className="z-20 min-w-56 rounded-md border border-rule bg-sheet p-1 shadow-md"
					>
						<Menu.Item className={itemClass} onSelect={exportPdf}>
							Export PDF
						</Menu.Item>
						<Menu.Item
							className={itemClass}
							onSelect={() =>
								downloadFountain(currentScript(editor, doc), project.name)
							}
						>
							Export Fountain
						</Menu.Item>
						{canImport ? (
							<Menu.Item
								className={itemClass}
								onSelect={() => fileInput.current?.click()}
							>
								Import Fountain…
							</Menu.Item>
						) : null}
						{can("download-archive") ? (
							<>
								<Menu.Separator className="my-1 h-px bg-rule" />
								<Menu.Item asChild className={itemClass}>
									<a href={api.projects.archiveUrl(project.id)} download>
										Download project archive
									</a>
								</Menu.Item>
							</>
						) : null}
					</Menu.Content>
				</Menu.Portal>
			</Menu.Root>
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
			<Modal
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
				<p className="text-sm text-ink-soft">
					The file has {pending?.script.elements.length ?? 0} elements.
				</p>
				<ErrorText error={importError} />
				<div className="mt-5 flex justify-end gap-2">
					<Button variant="quiet" onClick={() => setPending(null)}>
						Cancel
					</Button>
					<Button variant="danger" onClick={replaceScript}>
						Replace script
					</Button>
				</div>
			</Modal>
		</>
	);
}
