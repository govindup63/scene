import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
	type ElementType,
	FORMATS,
	listScenes,
	normalizeCharacterName,
	type PmDoc,
	pmToElements,
	type ScriptElement,
	sceneAt,
} from "@scene/script";
import type { Editor } from "@tiptap/core";
import { Collaboration, isChangeOrigin } from "@tiptap/extension-collaboration";
import { CollaborationCaret } from "@tiptap/extension-collaboration-caret";
import type { Transaction } from "@tiptap/pm/state";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import {
	Bold,
	Check,
	ChevronDown,
	FileText,
	Italic,
	Maximize2,
	Minimize2,
	PanelRight,
	Underline,
} from "lucide-react";
import {
	type CSSProperties,
	type RefObject,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { useNavigate } from "react-router";
import type * as Y from "yjs";
import { Button, buttonClass } from "../../components/Button";
import { IconButton } from "../../components/IconButton";
import {
	Menu,
	MenuContent,
	MenuItem,
	MenuTrigger,
} from "../../components/Menu";
import { Segmented } from "../../components/Segmented";
import { Skeleton } from "../../components/Skeleton";
import { Busy } from "../../components/ui";
import { type CollabDoc, useCollabDoc, userColor } from "../../lib/collab";
import { useTheme } from "../../lib/theme";
import { useSession } from "../auth/session";
import { useMarginOpen } from "../characters/margin";
import { useCharacters } from "../characters/queries";
import { useProject } from "../projects/ProjectContext";
import { usePresenceSource } from "../projects/presence-source";
import { ReaderCite } from "../reader/ask/references";
import { ReaderNoteMarks } from "../reader/notes/marks";
import { NoteMarks } from "../reader/notes/NoteMarks";
import { PencilLayer } from "../reader/pencil/PencilLayer";
import { hasSuggestion, ReaderPencil } from "../reader/pencil/suggestion";
import {
	FocusAsk,
	PencilToolbarButton,
	ReaderToolbarButton,
	SidePanel,
	useScriptReader,
} from "../reader/script";
import { renderCaret, renderSelection } from "./carets";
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
import { planPages, sceneEighths } from "./pagination";
import { ScriptPaste } from "./paste";
import { currentSceneIndex, SceneList } from "./SceneList";
import { ELEMENT_LABELS, scriptSchemaExtensions } from "./schema";
import {
	arrangePage,
	type SheetPlace,
	useWhitePage,
	useZoom,
	ZOOM_CHOICES,
	ZOOM_LABELS,
	type ZoomChoice,
} from "./sheet";
import { PageDecorations, setPagePlan } from "./sheet-decorations";
import {
	FOCUS_SHORTCUT,
	MARGIN_SHORTCUT,
	pageShortcut,
	TITLE_PAGE_SHORTCUT,
} from "./shortcuts";
import { ConnectionNotice, SaveStatus } from "./status";
import { TitlePageEditor } from "./TitlePageEditor";
import "./page.css";

const FORMAT_CSS = formatStyles();
const icon = { size: 16, strokeWidth: 1.5 } as const;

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
	return (
		<Menu>
			<MenuTrigger
				aria-label={`Element: ${ELEMENT_LABELS[current]}`}
				disabled={!editor.isEditable}
				className={`${buttonClass({ variant: "ghost", size: "sm" })} min-w-32 justify-between text-ink`}
			>
				<span>{ELEMENT_LABELS[current]}</span>
				<ChevronDown
					aria-hidden
					size={14}
					strokeWidth={1.5}
					className="text-muted"
				/>
			</MenuTrigger>
			<MenuContent
				align="start"
				className="min-w-56"
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					editor.commands.focus();
				}}
			>
				{ELEMENT_SHORTCUTS.filter(({ type }) => available.includes(type)).map(
					({ type, key }) => (
						<MenuItem
							key={type}
							shortcut={key}
							icon={
								type === current ? (
									<Check {...icon} />
								) : (
									<span className="size-4" />
								)
							}
							onSelect={() => setElementType(editor, type)}
						>
							{ELEMENT_LABELS[type]}
						</MenuItem>
					),
				)}
			</MenuContent>
		</Menu>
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
		{ name: "bold", label: "Bold", key: "Mod-B", glyph: <Bold {...icon} /> },
		{
			name: "italic",
			label: "Italic",
			key: "Mod-I",
			glyph: <Italic {...icon} />,
		},
		{
			name: "underline",
			label: "Underline",
			key: "Mod-U",
			glyph: <Underline {...icon} />,
		},
	] as const;
	return (
		<div className="flex gap-0.5">
			{marks.map((mark) => (
				<IconButton
					key={mark.name}
					label={mark.label}
					shortcut={mark.key}
					icon={mark.glyph}
					size="sm"
					aria-pressed={active[mark.name]}
					disabled={!editor.isEditable}
					onMouseDown={(event) => event.preventDefault()}
					onClick={() => editor.chain().focus().toggleMark(mark.name).run()}
				/>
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
			className="layer-raised fixed z-menu min-w-48 p-1"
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
					className={`cursor-pointer rounded-control px-2.5 py-1.5 font-script text-body ${index === popup.index ? "bg-ink/8 text-ink" : "text-ink-2 hover:bg-ink/6"}`}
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

const WIDE = "(min-width: 1024px)";

function subscribeWide(listener: () => void) {
	const query = window.matchMedia(WIDE);
	query.addEventListener("change", listener);
	return () => query.removeEventListener("change", listener);
}

// How the Page is laid out across `rowRef` (the scene list, the canvas, and the margin), and
// where the sheet sits on the canvas. Measured again whenever the row or the canvas's
// scrollbar changes.
function usePageArrangement(
	rowRef: RefObject<HTMLDivElement | null>,
	canvasRef: RefObject<HTMLDivElement | null>,
	{
		marginOpen,
		focus,
		zoom,
	}: { marginOpen: boolean; focus: boolean; zoom: ZoomChoice },
): (SheetPlace & { scenes: boolean }) | null {
	const wide = useSyncExternalStore(
		subscribeWide,
		() => window.matchMedia(WIDE).matches,
	);
	const [row, setRow] = useState(0);
	useLayoutEffect(() => {
		const rowNode = rowRef.current;
		const canvas = canvasRef.current;
		if (!rowNode || !canvas) return;
		const measure = () =>
			setRow(rowNode.clientWidth - (canvas.offsetWidth - canvas.clientWidth));
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(rowNode);
		observer.observe(canvas);
		return () => observer.disconnect();
	}, [rowRef, canvasRef]);
	if (row === 0) return null;
	return arrangePage({
		row,
		scenesFit: wide && !focus,
		marginOpen: marginOpen && !focus,
		zoom,
	});
}

// Focus mode: the root element carries data-page-focus (read by page.css to hide the shared
// bar), and the line being written is kept near the middle of the canvas.
function useFocusMode(
	editor: Editor | null,
	canvasRef: RefObject<HTMLDivElement | null>,
) {
	const [focus, setFocus] = useState(false);
	const [announcement, setAnnouncement] = useState("");
	const toggle = useCallback(() => {
		setFocus((current) => {
			setAnnouncement(
				current
					? "Focus mode off."
					: "Focus mode on. Press Escape to leave it.",
			);
			return !current;
		});
	}, []);

	useEffect(() => {
		const root = document.documentElement;
		if (focus) root.setAttribute("data-page-focus", "");
		return () => root.removeAttribute("data-page-focus");
	}, [focus]);

	useEffect(() => {
		if (!focus || !editor) return;
		let frame = 0;
		// After the browser has laid the sheet out again: a new zoom or new page breaks move text.
		const keepCentred = () => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => {
				const canvas = canvasRef.current;
				if (!canvas || editor.isDestroyed) return;
				const caret = editor.view.coordsAtPos(editor.state.selection.head);
				const box = canvas.getBoundingClientRect();
				const offset = caret.top - (box.top + box.height / 2);
				if (Math.abs(offset) > 4) canvas.scrollTop += offset;
			});
		};
		// Someone else's edit does not pull the view back to this writer's line.
		const onTransaction = ({ transaction }: { transaction: Transaction }) => {
			if (
				!isChangeOrigin(transaction) &&
				(transaction.selectionSet || transaction.docChanged)
			)
				keepCentred();
		};
		keepCentred();
		editor.on("transaction", onTransaction);
		const observer = new ResizeObserver(keepCentred);
		observer.observe(editor.view.dom);
		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
			editor.off("transaction", onTransaction);
		};
	}, [focus, editor, canvasRef]);

	return { focus, toggle, announcement };
}

function Divider() {
	return <span aria-hidden className="mx-1.5 h-5 w-px shrink-0 bg-rule" />;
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
	const [zoom, setZoom] = useZoom();
	const [whitePage, toggleWhitePage] = useWhitePage();
	const dark = useTheme().resolved === "dark";

	const editor = useEditor(
		{
			extensions: [
				...scriptSchemaExtensions,
				ScriptKeymap.configure({ format }),
				ScriptCompletion,
				ScriptPaste,
				CueLinks,
				PageDecorations,
				ReaderCite,
				ReaderNoteMarks.configure({ document: doc }),
				ReaderPencil,
				Collaboration.configure({ document: doc, field: "content" }),
				CollaborationCaret.configure({
					provider,
					user: { id: userId, name: userName, color: userColor(userId) },
					render: renderCaret,
					selectionRender: renderSelection,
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
	// Page breaks and scene lengths come from the same layout as the PDF, made a moment after
	// typing stops (see useElements), never on a keystroke.
	const plan = useMemo(() => planPages(elements, format), [elements, format]);
	useEffect(() => {
		if (editor) setPagePlan(editor, plan);
	}, [editor, plan]);
	const lengths = useMemo(
		() =>
			scenes.map((scene, i) =>
				sceneEighths(
					plan,
					scene.elementIndex,
					scenes[i + 1]?.elementIndex ?? null,
				),
			),
		[plan, scenes],
	);
	const pages = Math.max(plan.pages, 1);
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
	usePresenceSource(provider);

	const rowRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLDivElement>(null);
	const {
		focus,
		toggle: toggleFocus,
		announcement,
	} = useFocusMode(editor, canvasRef);
	const place = usePageArrangement(rowRef, canvasRef, {
		marginOpen,
		focus,
		zoom,
	});
	const reader = useScriptReader({
		marginOpen,
		toggleMargin,
		focus,
		synced: status === "saved" || status === "saving",
	});

	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			const action = pageShortcut(event);
			if (action === "focus") {
				event.preventDefault();
				toggleFocus();
			} else if (action === "title-page") {
				event.preventDefault();
				setTitlePageOpen(true);
			} else if (
				event.key === "Escape" &&
				focus &&
				!(editor && completionState(editor.state)) &&
				!(editor && hasSuggestion(editor.state)) &&
				!document.querySelector('[role="dialog"], [role="menu"]')
			) {
				toggleFocus();
			}
		}
		// Captured before the editor and any open tooltip see Escape: a completion list or a
		// dialog takes Escape first, and is checked for here while it is still open.
		document.addEventListener("keydown", onKeyDown, true);
		return () => document.removeEventListener("keydown", onKeyDown, true);
	}, [editor, focus, toggleFocus]);

	const downloadLocal = () => {
		if (editor) downloadFountain(currentScript(editor, doc), project.name);
	};
	const scale = place?.scale ?? 1;
	const fitted = zoom !== "fit" && scale < Number(zoom);

	return (
		<div className="page-screen flex flex-col">
			<style>{FORMAT_CSS}</style>
			<p role="status" aria-live="polite" className="sr-only">
				{announcement}
			</p>
			<ConnectionNotice
				status={status}
				deniedReason={deniedReason}
				onDownload={downloadLocal}
			/>
			<div ref={rowRef} className="flex min-h-0 flex-1">
				{focus || place?.scenes === false ? null : (
					<aside
						aria-label="Scenes"
						className={`w-64 shrink-0 flex-col border-r border-rule bg-surface ${place ? "flex" : "hidden lg:flex"}`}
					>
						<div className="flex h-11 shrink-0 items-center justify-between border-b border-rule px-4">
							<h2 className="text-label text-ink">Scenes</h2>
							{scenes.length > 0 ? (
								<span className="text-small text-muted tabular-nums">
									{scenes.length}
								</span>
							) : null}
						</div>
						<div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
							<SceneList
								scenes={scenes}
								lengths={lengths}
								current={currentSceneIndex(scenes, cursorIndex)}
								onSelect={(index) => editor && scrollToElement(editor, index)}
							/>
						</div>
					</aside>
				)}
				<div className="flex min-w-0 flex-1 flex-col">
					{editor && !focus ? (
						<div
							role="toolbar"
							aria-label="Script tools"
							className="flex h-11 shrink-0 items-center gap-0.5 border-b border-rule bg-surface pr-3 pl-1.5"
						>
							<ElementPicker
								editor={editor}
								available={FORMATS[format].available}
							/>
							<Divider />
							<MarkButtons editor={editor} />
							<div className="ml-auto flex items-center gap-0.5">
								<IconButton
									label="Title page"
									shortcut={TITLE_PAGE_SHORTCUT}
									size="sm"
									icon={<FileText {...icon} />}
									onClick={() => setTitlePageOpen(true)}
								/>
								<IconButton
									label="Margin"
									shortcut={MARGIN_SHORTCUT}
									size="sm"
									aria-pressed={marginOpen && reader.tab === "scene"}
									icon={<PanelRight {...icon} />}
									onClick={() =>
										marginOpen && reader.tab !== "scene"
											? reader.showTab("scene")
											: toggleMargin()
									}
								/>
								<ReaderToolbarButton reader={reader} />
								<PencilToolbarButton reader={reader} />
								<Divider />
								<IconButton
									label="Focus mode"
									shortcut={FOCUS_SHORTCUT}
									size="sm"
									icon={<Maximize2 {...icon} />}
									onClick={toggleFocus}
								/>
							</div>
						</div>
					) : null}
					<div className="relative flex min-h-0 flex-1 overflow-hidden">
						<div
							ref={canvasRef}
							className="page-canvas min-w-0 flex-1 overflow-x-hidden overflow-y-auto bg-canvas"
						>
							<div
								className={focus ? "pt-12 pb-[50dvh]" : "pt-8 pb-12"}
								style={{
									paddingLeft: place?.left ?? 0,
									visibility: place ? undefined : "hidden",
								}}
							>
								<div
									className="script-sheet w-fit"
									data-white-page={dark && whitePage ? "" : undefined}
									style={{ "--zoom": scale } as CSSProperties}
								>
									<EditorContent editor={editor} />
								</div>
							</div>
						</div>
						{marginOpen && !focus ? (
							<SidePanel
								reader={reader}
								drawer={place?.drawer ?? false}
								onClose={toggleMargin}
							/>
						) : null}
						{focus && reader.focusAskOpen ? (
							<FocusAsk onClose={reader.closeFocusAsk} />
						) : null}
						{focus ? (
							<IconButton
								label="Leave focus mode"
								shortcut="Escape"
								tooltipSide="left"
								icon={<Minimize2 {...icon} />}
								onClick={toggleFocus}
								className="absolute top-3 right-6 z-floating opacity-70 hover:opacity-100 focus-visible:opacity-100"
							/>
						) : null}
					</div>
					{focus ? null : (
						<footer className="flex h-9 shrink-0 items-center gap-4 border-t border-rule bg-surface pr-2 pl-4 text-small text-ink-2">
							<SaveStatus status={status} />
							<span className="tabular-nums">
								{pages === 1 ? "About 1 page" : `About ${pages} pages`}
							</span>
							<div className="ml-auto flex items-center gap-2">
								{dark ? (
									<Button
										variant="ghost"
										size="sm"
										aria-pressed={whitePage}
										onClick={toggleWhitePage}
									>
										White page
									</Button>
								) : null}
								{fitted ? (
									<span
										className="text-muted tabular-nums"
										title="Scaled down to fit the window"
									>
										{Math.round(scale * 100)}%
									</span>
								) : null}
								<Segmented
									label="Zoom"
									size="sm"
									value={zoom}
									onValueChange={setZoom}
									options={ZOOM_CHOICES.map((choice) => ({
										value: choice,
										label: ZOOM_LABELS[choice],
									}))}
								/>
							</div>
						</footer>
					)}
				</div>
			</div>
			{editor ? (
				<>
					<CompletionPopup editor={editor} />
					<NoteMarks
						editor={editor}
						onSelect={reader.showNote}
						inPlace={focus}
					/>
					<PencilLayer editor={editor} />
				</>
			) : null}
			<TitlePageEditor
				doc={doc}
				open={titlePageOpen}
				onOpenChange={setTitlePageOpen}
				readOnly={!editable}
			/>
		</div>
	);
}

// The Page's own layout, still: the scene list, the toolbar, and a sheet with a few lines on it,
// so nothing jumps when the script arrives.
function OpeningScript() {
	return (
		<Busy label="Opening the script" className="page-screen flex">
			<div className="hidden w-64 shrink-0 border-r border-rule bg-surface lg:block" />
			<div className="flex min-w-0 flex-1 flex-col">
				<div className="h-11 shrink-0 border-b border-rule bg-surface" />
				<div className="flex min-h-0 flex-1 justify-center overflow-hidden bg-canvas pt-8">
					<div className="flex aspect-[8.5/11] w-[min(612px,calc(100%-4rem))] flex-col gap-4 self-start rounded-page bg-page px-[12%] pt-[12%] shadow-page">
						<Skeleton className="h-3 w-2/5" />
						<Skeleton className="h-3 w-full" />
						<Skeleton className="h-3 w-4/5" />
						<Skeleton className="mt-2 h-3 w-1/5 self-center" />
						<Skeleton className="h-3 w-3/5 self-center" />
					</div>
				</div>
				<div className="h-9 shrink-0 border-t border-rule bg-surface" />
			</div>
		</Busy>
	);
}

export function PageEditor() {
	const { project } = useProject();
	const collab = useCollabDoc(`script.${project.id}`);
	if (!collab.ready) return <OpeningScript />;
	return (
		<ScriptEditor
			doc={collab.doc}
			provider={collab.provider}
			status={collab.status}
			deniedReason={collab.deniedReason}
		/>
	);
}
