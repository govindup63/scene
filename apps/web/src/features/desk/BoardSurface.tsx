import type { ArrowEnd, DrawingPoint } from "@scene/shared";
import {
	type NodeChangeset,
	Panel,
	ReactFlow,
	ReactFlowProvider,
	useReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { X } from "lucide-react";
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
import { IconButton } from "../../components/IconButton";
import type { RevisionColorName } from "../../components/revision";
import { useToast } from "../../components/toast";
import { api } from "../../lib/api";
import { isShortcut } from "../../lib/keys";
import {
	CharacterFramesContext,
	carryMembers,
	useCharacterFrameActions,
	useFocusParam,
} from "../characters/frame";
import { ArrowLayer } from "./arrow-tool";
import { revisionName } from "./colors";
import { DeskContext, type DeskContextValue } from "./context";
import { DrawingLayer, strokeToItem } from "./drawing";
import { ingestFiles, ingestText } from "./ingest";
import { deskNodeTypes } from "./items/registry";
import type { DeskNode } from "./items/types";
import {
	finishedMoves,
	layoutArrows,
	nodeRects,
	releaseTextHeights,
	syncNodes,
} from "./nodes";
import { type BoardStore, type DeskItem, useBoardItems } from "./store";
import { BoardToolbar } from "./toolbar";
import {
	DESK_KEYS,
	ignoresShortcuts,
	type Tool,
	type ToolId,
	toolForKey,
} from "./tools";
import { DotGrid, FIT_PADDING, ZoomCluster } from "./zoom";

// Notes carry a tag colour; drawings and arrows are drawn in theirs.
function itemColor(item: DeskItem): RevisionColorName | null {
	if (item.type === "text") return revisionName(item.tag);
	if (item.type === "drawing" || item.type === "arrow")
		return revisionName(item.color);
	return null;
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
	loaded: boolean;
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
	loaded,
}: {
	store: BoardStore;
	canEdit: boolean;
	projectId: string;
	boardId: string;
	// Whether the board's content has arrived: from the server, or from this device when offline.
	loaded: boolean;
}) {
	const items = useBoardItems(store);
	const toast = useToast();
	const { screenToFlowPosition, fitView } = useReactFlow();
	const wrapper = useRef<HTMLDivElement>(null);
	const fileInput = useRef<HTMLInputElement>(null);
	const pointer = useRef<{ x: number; y: number } | null>(null);
	const pendingSelect = useRef(new Set<string>());
	const [nodes, setNodes] = useState<DeskNode[]>(() =>
		layoutArrows(syncNodes([], items, deskNodeTypes)),
	);
	const [tool, setTool] = useState<Tool>("select");
	const [color, setColor] = useState<RevisionColorName>("Ink");
	const [focusId, setFocusId] = useState<string | null>(null);
	const [uploading, setUploading] = useState(0);
	const [tooLarge, setTooLarge] = useState<string | null>(null);
	const focus = useFocusParam(store);
	// The board fits its view once, when its content has arrived. Fitting to this device's copy
	// alone could frame part of the board when edits made elsewhere are still on their way.
	// A writer who has started working before then keeps the view they are working in.
	const fitted = useRef(focus.focusing);
	const keepView = useCallback(() => {
		fitted.current = true;
	}, []);
	const nodesRef = useRef(nodes);
	nodesRef.current = nodes;

	useLayoutEffect(() => {
		const arrivals = new Set(
			[...pendingSelect.current].filter((id) =>
				items.some((item) => item.id === id),
			),
		);
		for (const id of arrivals) pendingSelect.current.delete(id);
		setNodes((previous) =>
			layoutArrows(syncNodes(previous, items, deskNodeTypes, arrivals)),
		);
	}, [items]);

	useEffect(() => {
		if (!loaded || fitted.current) return;
		fitted.current = true;
		if (store.getItems().length > 0)
			void fitView({ padding: FIT_PADDING, maxZoom: 1 });
	}, [loaded, fitView, store]);

	const selectWhenAdded = useCallback((ids: string[]) => {
		for (const id of ids) pendingSelect.current.add(id);
	}, []);

	const onNodesChange = useCallback(
		(changes: NodeChangeset<DeskNode>) => {
			setNodes((current) =>
				layoutArrows(releaseTextHeights(changes.applyTo(current))),
			);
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
					onError: (message) => toast(message, "error"),
				});
			} finally {
				setUploading((count) => count - files.length);
			}
		},
		[store, projectId, toast],
	);

	const chooseTool = useCallback(
		(id: ToolId) => {
			if (id === "character") characterFrames.actions.create();
			else if (id === "upload") fileInput.current?.click();
			else setTool(id);
		},
		[characterFrames.actions],
	);

	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			if (ignoresShortcuts(event.target)) return;
			if (isShortcut(event, DESK_KEYS.select)) {
				setTool("select");
				return;
			}
			if (!canEdit) return;
			if (isShortcut(event, DESK_KEYS.undo)) {
				event.preventDefault();
				store.undoManager.undo();
			} else if (DESK_KEYS.redo.some((keys) => isShortcut(event, keys))) {
				event.preventDefault();
				store.undoManager.redo();
			} else if (isShortcut(event, DESK_KEYS.duplicate)) {
				event.preventDefault();
				const selected = nodesRef.current
					.filter((node) => node.selected)
					.map((node) => node.id);
				if (selected.length > 0) selectWhenAdded(store.duplicate(selected));
			} else if (
				!(event.metaKey || event.ctrlKey || event.altKey || event.repeat)
			) {
				const match = toolForKey(event.key);
				if (!match) return;
				// The letter must not land in the field a tool may open, such as the character's name.
				event.preventDefault();
				chooseTool(match.id);
			}
		}
		function onPaste(event: ClipboardEvent) {
			if (!canEdit || ignoresShortcuts(event.target) || !event.clipboardData)
				return;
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
	}, [canEdit, store, dropPoint, upload, selectWhenAdded, chooseTool]);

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

	function onArrow(from: ArrowEnd, to: ArrowEnd) {
		selectWhenAdded([store.add({ type: "arrow", from, to, color })]);
		setTool("select");
	}

	const coloured =
		tool === "select"
			? nodes.filter((node) => node.selected && itemColor(node.data.item))
			: [];
	const showColors = tool === "draw" || tool === "arrow" || coloured.length > 0;
	const first = coloured[0]?.data.item;
	const shownColor = (first && itemColor(first)) ?? color;

	function chooseColor(name: RevisionColorName) {
		setColor(name);
		for (const node of coloured) {
			store.update(
				node.id,
				node.data.item.type === "text" ? { tag: name } : { color: name },
			);
		}
	}

	const clearFocus = useCallback(() => setFocusId(null), []);
	const context = useMemo<DeskContextValue>(
		() => ({ store, boardId, canEdit, focusId, clearFocus }),
		[store, boardId, canEdit, focusId, clearFocus],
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
					onPointerDownCapture={keepView}
					onWheelCapture={keepView}
					onKeyDownCapture={keepView}
					onDropCapture={keepView}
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
							setNodes((current) =>
								layoutArrows(carryMembers(current, dragged)),
							)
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
						onDelete={({ nodes: removed }) => {
							const rects = nodeRects(nodesRef.current);
							store.remove(
								removed.map((node) => node.id),
								(id) => rects.get(id),
							);
						}}
						onInit={focus.onInit}
						proOptions={{ hideAttribution: true }}
						onPaneClick={onPaneClick}
						nodesDraggable={canEdit}
						nodesConnectable={false}
						deleteKeyCode={canEdit ? DESK_KEYS.delete : null}
						multiSelectionKeyCode={["Shift", "Meta", "Control"]}
						selectionOnDrag
						panOnDrag={[1, 2]}
						panOnScroll
						zoomOnDoubleClick={false}
						onlyRenderVisibleElements
						minZoom={0.1}
						maxZoom={4}
					>
						<DotGrid />
						<ZoomCluster />
						{canEdit ? (
							<Panel position="bottom-center">
								<BoardToolbar
									tool={tool}
									onTool={chooseTool}
									colors={
										showColors
											? { value: shownColor, onChoose: chooseColor }
											: null
									}
								>
									{tooLarge ? (
										<div
											role="alert"
											className="flex animate-enter items-start gap-3 rounded-card border border-danger bg-raised px-3 py-2 text-danger shadow-raised"
										>
											<span>{tooLarge}</span>
											<IconButton
												label="Dismiss"
												size="sm"
												icon={<X size={16} strokeWidth={1.5} />}
												className="-my-1 -mr-2"
												onClick={() => setTooLarge(null)}
											/>
										</div>
									) : null}
									{uploading > 0 ? (
										<p
											role="status"
											className="layer-raised animate-enter px-3 py-1.5 text-ink-2"
										>
											Uploading {uploading} {uploading === 1 ? "file" : "files"}
											…
										</p>
									) : null}
								</BoardToolbar>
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
							</Panel>
						) : null}
						{canEdit && tool === "draw" ? (
							<DrawingLayer color={color} onStroke={onStroke} />
						) : null}
						{canEdit && tool === "arrow" ? (
							<ArrowLayer color={color} onArrow={onArrow} />
						) : null}
					</ReactFlow>
					{items.length === 0 ? (
						<p className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 px-6 text-center text-ink-2 select-none">
							{canEdit
								? "Double-click to write a note, or drop images, sound, files, and links here."
								: "Nothing is on this board yet."}
						</p>
					) : null}
				</div>
				{characterFrames.dialogs}
			</CharacterFramesContext.Provider>
		</DeskContext.Provider>
	);
}
