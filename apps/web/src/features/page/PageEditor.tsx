import type { HocuspocusProvider } from "@hocuspocus/provider";
import * as Menu from "@radix-ui/react-dropdown-menu";
import {
	type ElementType,
	FORMATS,
	listScenes,
	normalizeCharacterName,
	type PmDoc,
	pageCount,
	pmToElements,
	type ScriptElement,
	sceneAt,
} from "@scene/script";
import type { Editor } from "@tiptap/core";
import { Collaboration } from "@tiptap/extension-collaboration";
import { CollaborationCaret } from "@tiptap/extension-collaboration-caret";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import type * as Y from "yjs";
import { Button, Loading } from "../../components/ui";
import { type CollabDoc, useCollabDoc, userColor } from "../../lib/collab";
import { useSession } from "../auth/session";
import { MARGIN_SHORTCUT, Margin, useMarginOpen } from "../characters/margin";
import { useCharacters } from "../characters/queries";
import { useProject } from "../projects/ProjectContext";
import {
	acceptCompletion,
	completionState,
	ScriptCompletion,
	setExtraCharacterNames,
	useExtraCharacterNames,
} from "./completion";
import { clearPageState, setPageState } from "./context";
import { type CueLink, CueLinks, setCueLinks } from "./cue-links";
import { formatStyles } from "./formatStyles";
import { currentScript, downloadFountain } from "./io";
import {
	currentElementType,
	ELEMENT_SHORTCUTS,
	ScriptKeymap,
	setElementType,
} from "./keymap";
import { ScriptPaste } from "./paste";
import { currentSceneIndex, SceneList } from "./SceneList";
import { ELEMENT_LABELS, scriptSchemaExtensions } from "./schema";
import { ConnectionNotice, SaveStatus } from "./status";
import { TitlePageEditor } from "./TitlePageEditor";
import "./page.css";

const FORMAT_CSS = formatStyles();
const isMac =
	typeof navigator !== "undefined" &&
	/Mac|iP(hone|[oa]d)/.test(navigator.platform);

function shortcutLabel(key: string): string {
	return key.replace("Mod-", isMac ? "⌘" : "Ctrl+");
}

function readElements(editor: Editor): ScriptElement[] {
	return pmToElements(editor.getJSON() as PmDoc);
}

// Scene list, page count, and scene characters follow the text a moment after typing stops.
function useElements(editor: Editor | null): ScriptElement[] {
	const [elements, setElements] = useState<ScriptElement[]>([]);
	useEffect(() => {
		if (!editor) return;
		setElements(readElements(editor));
		let timer: ReturnType<typeof setTimeout> | undefined;
		const onUpdate = () => {
			clearTimeout(timer);
			timer = setTimeout(() => setElements(readElements(editor)), 250);
		};
		editor.on("update", onUpdate);
		return () => {
			clearTimeout(timer);
			editor.off("update", onUpdate);
		};
	}, [editor]);
	return elements;
}

function ElementPicker({
	editor,
	available,
}: {
	editor: Editor;
	available: ElementType[];
}) {
	const current = useEditorState({
		editor,
		selector: ({ editor }) => currentElementType(editor.state),
	});
	const shortcut = ELEMENT_SHORTCUTS.find((s) => s.type === current)?.key;
	return (
		<Menu.Root>
			<Menu.Trigger
				aria-label={`Element: ${ELEMENT_LABELS[current]}`}
				disabled={!editor.isEditable}
				className="inline-flex min-w-48 items-center justify-between gap-3 rounded-md border border-rule bg-sheet px-3 py-1.5 text-sm text-ink hover:border-ink-soft disabled:opacity-60"
			>
				<span>{ELEMENT_LABELS[current]}</span>
				{shortcut ? (
					<kbd className="font-sans text-xs text-muted">
						{shortcutLabel(shortcut)}
					</kbd>
				) : null}
			</Menu.Trigger>
			<Menu.Portal>
				<Menu.Content
					align="start"
					sideOffset={6}
					onCloseAutoFocus={(event) => {
						event.preventDefault();
						editor.commands.focus();
					}}
					className="z-20 min-w-56 rounded-md border border-rule bg-sheet p-1 shadow-md"
				>
					{ELEMENT_SHORTCUTS.filter(({ type }) => available.includes(type)).map(
						({ type, key }) => (
							<Menu.Item
								key={type}
								onSelect={() => setElementType(editor, type)}
								className={`flex cursor-pointer items-center justify-between gap-6 rounded px-3 py-2 text-sm outline-none data-highlighted:bg-accent-soft ${type === current ? "font-semibold text-ink" : "text-ink-soft"}`}
							>
								{ELEMENT_LABELS[type]}
								<kbd className="font-sans text-xs text-muted">
									{shortcutLabel(key)}
								</kbd>
							</Menu.Item>
						),
					)}
				</Menu.Content>
			</Menu.Portal>
		</Menu.Root>
	);
}

function MarkButtons({ editor }: { editor: Editor }) {
	const active = useEditorState({
		editor,
		selector: ({ editor }) => ({
			bold: editor.isActive("bold"),
			italic: editor.isActive("italic"),
			underline: editor.isActive("underline"),
		}),
	});
	const marks = [
		{
			name: "bold",
			label: "Bold",
			key: "Mod-B",
			glyph: "B",
			style: "font-bold",
		},
		{
			name: "italic",
			label: "Italic",
			key: "Mod-I",
			glyph: "I",
			style: "italic font-serif",
		},
		{
			name: "underline",
			label: "Underline",
			key: "Mod-U",
			glyph: "U",
			style: "underline",
		},
	] as const;
	return (
		<div className="flex gap-1">
			{marks.map((mark) => (
				<button
					key={mark.name}
					type="button"
					aria-label={mark.label}
					title={`${mark.label} (${shortcutLabel(mark.key)})`}
					aria-pressed={active[mark.name]}
					disabled={!editor.isEditable}
					onMouseDown={(event) => event.preventDefault()}
					onClick={() => editor.chain().focus().toggleMark(mark.name).run()}
					className={`size-8 rounded-md text-sm ${mark.style} ${active[mark.name] ? "bg-accent-soft text-ink" : "text-ink-soft hover:bg-rule/50"} disabled:opacity-50`}
				>
					{mark.glyph}
				</button>
			))}
		</div>
	);
}

function CompletionPopup({ editor }: { editor: Editor }) {
	const popup = useEditorState({
		editor,
		selector: ({ editor }) => completionState(editor.state),
	});
	if (!popup) return null;
	const coords = editor.view.coordsAtPos(popup.from);
	return (
		<div
			role="listbox"
			aria-label={popup.kind === "character" ? "Characters" : "Locations"}
			className="fixed z-30 min-w-48 rounded-md border border-rule bg-sheet p-1 shadow-md"
			style={{ left: coords.left - 4, top: coords.bottom + 4 }}
		>
			{popup.items.map((item, index) => (
				<div
					key={item}
					role="option"
					tabIndex={-1}
					aria-selected={index === popup.index}
					onMouseDown={(event) => {
						event.preventDefault();
						acceptCompletion(editor, index);
					}}
					className={`cursor-pointer rounded px-3 py-1.5 font-mono text-sm ${index === popup.index ? "bg-accent-soft text-ink" : "text-ink-soft"}`}
				>
					{item}
				</div>
			))}
		</div>
	);
}

function scrollToElement(editor: Editor, elementIndex: number) {
	const { doc } = editor.state;
	if (elementIndex >= doc.childCount) return;
	let pos = 0;
	for (let i = 0; i < elementIndex; i++) pos += doc.child(i).nodeSize;
	editor
		.chain()
		.focus()
		.setTextSelection(pos + 1)
		.run();
	const dom = editor.view.nodeDOM(pos);
	if (dom instanceof HTMLElement)
		dom.scrollIntoView({ block: "center", behavior: "smooth" });
}

function ScriptEditor({
	doc,
	provider,
	status,
	deniedReason,
}: {
	doc: Y.Doc;
	provider: HocuspocusProvider;
	status: CollabDoc["status"];
	deniedReason: string | null;
}) {
	const { project, canEdit, userId } = useProject();
	const session = useSession();
	const userName = session.status === "signed-in" ? session.me.name : "";
	const format = project.format;
	const editable = canEdit && status !== "denied";
	const [titlePageOpen, setTitlePageOpen] = useState(false);
	const [marginOpen, toggleMargin] = useMarginOpen(project.id);

	const editor = useEditor(
		{
			extensions: [
				...scriptSchemaExtensions,
				ScriptKeymap.configure({ format }),
				ScriptCompletion,
				ScriptPaste,
				CueLinks,
				Collaboration.configure({ document: doc, field: "content" }),
				CollaborationCaret.configure({
					provider,
					user: { id: userId, name: userName, color: userColor(userId) },
				}),
			],
			editable,
			autofocus: editable ? "end" : false,
			editorProps: {
				attributes: {
					class: "script-page",
					"data-format": format,
					"aria-label": "Script",
					spellcheck: "true",
				},
			},
		},
		[doc, provider, format],
	);

	useEffect(() => {
		editor?.setEditable(editable);
	}, [editor, editable]);

	const extraNames = useExtraCharacterNames();
	useEffect(() => {
		if (editor) setExtraCharacterNames(editor, extraNames);
	}, [editor, extraNames]);

	const navigate = useNavigate();
	const characters = useCharacters(project.id);
	useEffect(() => {
		if (!editor) return;
		const links: CueLink[] = [];
		for (const character of characters) {
			if (!character.boardId) continue;
			links.push({
				name: normalizeCharacterName(character.name),
				characterId: character.id,
				boardId: character.boardId,
			});
		}
		setCueLinks(editor, links, (link) =>
			navigate(
				`/p/${project.id}/desk/${link.boardId}?focus=${link.characterId}`,
			),
		);
	}, [editor, characters, navigate, project.id]);

	const elements = useElements(editor);
	const cursorIndex =
		useEditorState({
			editor,
			selector: ({ editor }) =>
				editor ? editor.state.selection.$from.index(0) : 0,
		}) ?? 0;
	const scenes = useMemo(() => listScenes(elements), [elements]);
	const pages = useMemo(() => pageCount(elements, format), [elements, format]);
	const sceneCharacters = useMemo(
		() => sceneAt(elements, cursorIndex).characters,
		[elements, cursorIndex],
	);

	useEffect(() => {
		setPageState({ editor, doc, provider });
	}, [editor, doc, provider]);
	useEffect(() => {
		setPageState({ sceneCharacters });
	}, [sceneCharacters]);
	useEffect(() => clearPageState, []);

	const downloadLocal = () => {
		if (editor) downloadFountain(currentScript(editor, doc), project.name);
	};

	return (
		<div className="flex flex-1 flex-col">
			<style>{FORMAT_CSS}</style>
			<ConnectionNotice
				status={status}
				deniedReason={deniedReason}
				onDownload={downloadLocal}
			/>
			<div className="flex flex-1">
				<aside
					aria-label="Scenes"
					className="sticky top-0 hidden max-h-screen w-64 shrink-0 overflow-y-auto border-r border-rule py-4 pr-2 pl-3 lg:block"
				>
					<h2 className="px-3 pb-2 font-sans text-xs font-semibold tracking-wide text-muted uppercase">
						Scenes
					</h2>
					<SceneList
						scenes={scenes}
						current={currentSceneIndex(scenes, cursorIndex)}
						onSelect={(index) => editor && scrollToElement(editor, index)}
					/>
				</aside>
				<div className="flex min-w-0 flex-1 flex-col">
					{editor ? (
						<div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-rule bg-paper/95 px-6 py-2 backdrop-blur">
							<ElementPicker
								editor={editor}
								available={FORMATS[format].available}
							/>
							<MarkButtons editor={editor} />
							<Button
								variant="quiet"
								className="ml-auto"
								onClick={() => setTitlePageOpen(true)}
							>
								Title page
							</Button>
							<Button
								variant="quiet"
								aria-pressed={marginOpen}
								title={`Characters in this scene (${MARGIN_SHORTCUT})`}
								onClick={toggleMargin}
								className={marginOpen ? "bg-accent-soft text-ink" : ""}
							>
								Margin
							</Button>
						</div>
					) : null}
					<div className="flex-1 overflow-x-auto px-6 py-8">
						<div className="mx-auto w-fit">
							<EditorContent editor={editor} />
						</div>
					</div>
					<footer className="sticky bottom-0 flex items-center gap-6 border-t border-rule bg-paper/95 px-6 py-2 text-sm text-ink-soft backdrop-blur">
						<SaveStatus status={status} />
						<span className="ml-auto tabular-nums">
							{pages === 1 ? "About 1 page" : `About ${pages} pages`}
						</span>
					</footer>
				</div>
				{marginOpen ? <Margin /> : null}
			</div>
			{editor ? <CompletionPopup editor={editor} /> : null}
			<TitlePageEditor
				doc={doc}
				open={titlePageOpen}
				onOpenChange={setTitlePageOpen}
				readOnly={!editable}
			/>
		</div>
	);
}

export function PageEditor() {
	const { project } = useProject();
	const collab = useCollabDoc(`script.${project.id}`);
	if (!collab.ready) {
		return <Loading label="Opening the script" />;
	}
	return (
		<ScriptEditor
			doc={collab.doc}
			provider={collab.provider}
			status={collab.status}
			deniedReason={collab.deniedReason}
		/>
	);
}
