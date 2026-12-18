import type { DrawingPoint } from "@scene/shared";
import {
	Background,
	BackgroundVariant,
	Controls,
	type NodeChangeset,
	Panel,
	ReactFlow,
	ReactFlowProvider,
	useReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
	type DragEvent,
	type MouseEvent,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { useToast } from "../../components/toast";
import { api } from "../../lib/api";
import {
	CharacterFramesContext,
	carryMembers,
	useCharacterFrameActions,
	useFocusParam,
} from "../characters/frame";
import { DeskContext, type DeskContextValue } from "./context";
import { DRAW_COLORS, DrawingLayer, strokeToItem } from "./drawing";
import { ingestFiles, ingestText } from "./ingest";
import { deskNodeTypes } from "./items/registry";
import type { DeskNode } from "./items/types";
import { finishedMoves, releaseTextHeights, syncNodes } from "./nodes";
import { type BoardStore, useBoardItems } from "./store";

type Tool = "select" | "text" | "draw";

const TOOLS: { id: Tool; label: string; key: string }[] = [
	{ id: "select", label: "Select", key: "v" },
	{ id: "text", label: "Text", key: "t" },
	{ id: "draw", label: "Draw", key: "p" },
];

function isEditable(target: EventTarget | null): boolean {
	if (!(target instanceof HTMLElement)) return false;
	return (
		target.isContentEditable ||
		target.tagName === "INPUT" ||
		target.tagName === "TEXTAREA" ||
		target.tagName === "SELECT"
	);
}

function isPane(target: EventTarget | null): boolean {
	return (
		target instanceof Element && target.classList.contains("react-flow__pane")
	);
}

export function BoardSurface(props: {
	store: BoardStore;
	canEdit: boolean;
	projectId: string;
	boardId: string;
}) {
	return (
		<ReactFlowProvider>
			<Surface {...props} />
		</ReactFlowProvider>
	);
}

function Surface({
	store,
	canEdit,
	projectId,
	boardId,
}: {
	store: BoardStore;
	canEdit: boolean;
	projectId: string;
	boardId: string;
}) {
	const items = useBoardItems(store);
	const toast = useToast();
	const { screenToFlowPosition } = useReactFlow();
	const wrapper = useRef<HTMLDivElement>(null);
	const fileInput = useRef<HTMLInputElement>(null);
	const pointer = useRef<{ x: number; y: number } | null>(null);
	const pendingSelect = useRef(new Set<string>());
	const [nodes, setNodes] = useState<DeskNode[]>(() =>
		syncNodes([], items, deskNodeTypes),
	);
	const [tool, setTool] = useState<Tool>("select");
	const [color, setColor] = useState<string>(DRAW_COLORS[0].value);
	const [focusId, setFocusId] = useState<string | null>(null);
	const [uploading, setUploading] = useState(0);
	const [tooLarge, setTooLarge] = useState<string | null>(null);
	const focus = useFocusParam(store);
	const [initialFit] = useState(() => items.length > 0 && !focus.focusing);
	const nodesRef = useRef(nodes);
	nodesRef.current = nodes;

	useLayoutEffect(() => {
		const arrivals = new Set(
			[...pendingSelect.current].filter((id) =>
				items.some((item) => item.id === id),
			),
		);
		for (const id of arrivals) pendingSelect.current.delete(id);
		setNodes((previous) => syncNodes(previous, items, deskNodeTypes, arrivals));
	}, [items]);

	const selectWhenAdded = useCallback((ids: string[]) => {
		for (const id of ids) pendingSelect.current.add(id);
	}, []);

	const onNodesChange = useCallback(
		(changes: NodeChangeset<DeskNode>) => {
			setNodes((current) => releaseTextHeights(changes.applyTo(current)));
			if (!canEdit) return;
			const moves = finishedMoves(changes);
			if (moves.length > 0) store.setGeometry(moves);
		},
		[canEdit, store],
	);

	const flowPoint = useCallback(
		(clientX: number, clientY: number) => {
			const point = screenToFlowPosition({ x: clientX, y: clientY });
			return { x: Math.round(point.x), y: Math.round(point.y) };
		},
		[screenToFlowPosition],
	);

	// Where pasted or uploaded things land: under the pointer if it is over the board, otherwise
	// in the middle of the view.
	const dropPoint = useCallback(() => {
		if (pointer.current) return flowPoint(pointer.current.x, pointer.current.y);
		const rect = wrapper.current?.getBoundingClientRect();
		if (!rect) return { x: 0, y: 0 };
		return flowPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
	}, [flowPoint]);

	const addTextAt = useCallback(
		(clientX: number, clientY: number) => {
			const at = flowPoint(clientX, clientY);
			const id = store.add({ type: "text", x: at.x, y: at.y - 16 });
			selectWhenAdded([id]);
			setFocusId(id);
		},
		[flowPoint, store, selectWhenAdded],
	);

	const characterFrames = useCharacterFrameActions({
		store,
		projectId,
		boardId,
		viewCentre: dropPoint,
	});

	const upload = useCallback(
		async (files: File[], at: { x: number; y: number }) => {
			if (files.length === 0) return;
			setUploading((count) => count + files.length);
			try {
				await ingestFiles(files, at, {
					store,
					upload: (file) => api.files.upload(projectId, file),
					onTooLarge: setTooLarge,
					onError: toast,
				});
			} finally {
				setUploading((count) => count - files.length);
			}
		},
		[store, projectId, toast],
	);

	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			if (isEditable(event.target)) return;
			const mod = event.metaKey || event.ctrlKey;
			const key = event.key.toLowerCase();
			if (event.key === "Escape") {
				setTool("select");
				return;
			}
			if (!canEdit) return;
			if (mod && key === "z") {
				event.preventDefault();
				if (event.shiftKey) store.undoManager.redo();
				else store.undoManager.undo();
			} else if (mod && key === "y") {
				event.preventDefault();
				store.undoManager.redo();
			} else if (mod && key === "d") {
				event.preventDefault();
				const selected = nodesRef.current
					.filter((node) => node.selected)
					.map((node) => node.id);
				if (selected.length > 0) selectWhenAdded(store.duplicate(selected));
			} else if (!mod && !event.altKey) {
				const match = TOOLS.find((t) => t.key === key);
				if (match) setTool(match.id);
			}
		}
		function onPaste(event: ClipboardEvent) {
			if (!canEdit || isEditable(event.target) || !event.clipboardData) return;
			const files = [...event.clipboardData.files];
			const at = dropPoint();
			if (files.length > 0) {
				event.preventDefault();
				void upload(files, at);
				return;
			}
			const text = event.clipboardData.getData("text/plain");
			if (text.trim()) {
				event.preventDefault();
				selectWhenAdded([ingestText(store, text, at)]);
			}
		}
		document.addEventListener("keydown", onKeyDown);
		document.addEventListener("paste", onPaste);
		return () => {
			document.removeEventListener("keydown", onKeyDown);
			document.removeEventListener("paste", onPaste);
		};
	}, [canEdit, store, dropPoint, upload, selectWhenAdded]);

	function onDragOver(event: DragEvent<HTMLDivElement>) {
		if (!canEdit) return;
		event.preventDefault();
		event.dataTransfer.dropEffect = "copy";
	}

	function onDrop(event: DragEvent<HTMLDivElement>) {
		if (!canEdit) return;
		event.preventDefault();
		const at = flowPoint(event.clientX, event.clientY);
		const files = [...event.dataTransfer.files];
		if (files.length > 0) {
			void upload(files, at);
			return;
		}
		const text =
			event.dataTransfer.getData("text/uri-list").split("\n")[0] ||
			event.dataTransfer.getData("text/plain");
		if (text.trim()) selectWhenAdded([ingestText(store, text, at)]);
	}

	function onPaneClick(event: MouseEvent) {
		// The pane keeps focus where it was on mousedown, so a note being typed in would stay
		// focused after clicking away from it.
		if (document.activeElement instanceof HTMLElement)
			document.activeElement.blur();
		if (canEdit && tool === "text") {
			addTextAt(event.clientX, event.clientY);
			setTool("select");
		}
	}

	function onDoubleClick(event: MouseEvent<HTMLDivElement>) {
		if (canEdit && tool === "select" && isPane(event.target))
			addTextAt(event.clientX, event.clientY);
	}

	function onStroke(points: DrawingPoint[]) {
		const item = strokeToItem(points, color);
		if (item) store.add(item);
	}

	const clearFocus = useCallback(() => setFocusId(null), []);
	const context = useMemo<DeskContextValue>(
		() => ({ store, canEdit, focusId, clearFocus }),
		[store, canEdit, focusId, clearFocus],
	);

	return (
		<DeskContext.Provider value={context}>
			<CharacterFramesContext.Provider value={characterFrames.actions}>
				<div
					ref={wrapper}
					role="application"
					aria-label="Board"
					aria-roledescription="board"
					data-testid="board-surface"
					className={`absolute inset-0 ${tool === "text" ? "[&_.react-flow__pane]:cursor-text" : ""}`}
					onDragOver={onDragOver}
					onDrop={onDrop}
					onDoubleClick={onDoubleClick}
					onPointerMove={(event) => {
						pointer.current = { x: event.clientX, y: event.clientY };
					}}
					onPointerLeave={() => {
						pointer.current = null;
					}}
				>
					<ReactFlow<DeskNode>
						nodes={nodes}
						nodeTypes={deskNodeTypes}
						onNodesChange={onNodesChange}
						onNodeDrag={(_event, _node, dragged) =>
							setNodes((current) => carryMembers(current, dragged))
						}
						onBeforeDelete={async ({ nodes: removing }) => {
							// Deleting a character asks first; everything else goes at once.
							const frames = removing.filter(
								(node) => node.type === "character",
							);
							if (frames.length === 0) return true;
							characterFrames.actions.remove(frames.map((node) => node.id));
							const rest = removing.filter((node) => node.type !== "character");
							return rest.length > 0 ? { nodes: rest, edges: [] } : false;
						}}
						onDelete={({ nodes: removed }) =>
							store.remove(removed.map((node) => node.id))
						}
						onInit={focus.onInit}
						onPaneClick={onPaneClick}
						nodesDraggable={canEdit}
						nodesConnectable={false}
						deleteKeyCode={canEdit ? ["Backspace", "Delete"] : null}
						multiSelectionKeyCode={["Shift", "Meta", "Control"]}
						selectionOnDrag
						panOnDrag={[1, 2]}
						panOnScroll
						zoomOnDoubleClick={false}
						onlyRenderVisibleElements
						minZoom={0.1}
						maxZoom={4}
						fitView={initialFit}
						fitViewOptions={{ maxZoom: 1, padding: "20%" }}
					>
						<Background variant={BackgroundVariant.Dots} gap={24} size={1.5} />
						<Controls showInteractive={false} position="bottom-left" />
						{canEdit ? (
							<Panel position="top-left">
								<div
									role="toolbar"
									aria-label="Board tools"
									className="flex items-center gap-1 rounded-md border border-rule bg-sheet p-1 shadow-sm"
								>
									{TOOLS.map((t) => (
										<button
											key={t.id}
											type="button"
											aria-pressed={tool === t.id}
											title={`${t.label} (${t.key.toUpperCase()})`}
											onClick={() => setTool(t.id)}
											className={`rounded px-2.5 py-1.5 text-sm ${tool === t.id ? "bg-accent text-on-accent" : "text-ink-soft hover:bg-rule/50 hover:text-ink"}`}
										>
											{t.label}
										</button>
									))}
									{tool === "draw" ? (
										<fieldset className="ml-1 flex items-center gap-1 border-l border-rule pl-2">
											<legend className="sr-only">Colour</legend>
											{DRAW_COLORS.map((c) => (
												<button
													key={c.value}
													type="button"
													aria-label={c.name}
													aria-pressed={color === c.value}
													onClick={() => setColor(c.value)}
													className={`h-5 w-5 rounded-full border-2 ${color === c.value ? "border-ink" : "border-transparent"}`}
													style={{ backgroundColor: c.value }}
												/>
											))}
										</fieldset>
									) : null}
									<button
										type="button"
										onClick={() => fileInput.current?.click()}
										className="ml-1 rounded border-l border-rule px-2.5 py-1.5 text-sm text-ink-soft hover:bg-rule/50 hover:text-ink"
									>
										Upload
									</button>
									<button
										type="button"
										onClick={characterFrames.actions.create}
										className="rounded px-2.5 py-1.5 text-sm text-ink-soft hover:bg-rule/50 hover:text-ink"
									>
										Character
									</button>
									<input
										ref={fileInput}
										type="file"
										multiple
										hidden
										aria-label="Upload files"
										onChange={(event) => {
											const files = [...(event.target.files ?? [])];
											event.target.value = "";
											pointer.current = null;
											void upload(files, dropPoint());
										}}
									/>
								</div>
							</Panel>
						) : null}
						{uploading > 0 || tooLarge ? (
							<Panel position="bottom-center">
								{uploading > 0 ? (
									<p
										role="status"
										className="rounded-md border border-rule bg-sheet px-3 py-1.5 text-sm text-ink-soft shadow-sm"
									>
										Uploading {uploading} {uploading === 1 ? "file" : "files"}…
									</p>
								) : null}
								{tooLarge ? (
									<div
										role="alert"
										className="mb-2 flex items-start gap-3 rounded-md border border-danger bg-sheet px-3 py-2 text-sm text-danger shadow-sm"
									>
										<span>{tooLarge}</span>
										<button
											type="button"
											aria-label="Dismiss"
											onClick={() => setTooLarge(null)}
											className="leading-none text-muted hover:text-ink"
										>
											×
										</button>
									</div>
								) : null}
							</Panel>
						) : null}
						{canEdit && tool === "draw" ? (
							<DrawingLayer color={color} onStroke={onStroke} />
						) : null}
					</ReactFlow>
				</div>
				{characterFrames.dialogs}
			</CharacterFramesContext.Provider>
		</DeskContext.Provider>
	);
}
