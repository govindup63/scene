import type { Node, NodeProps } from "@xyflow/react";
import type { Point } from "../arrows";
import type { DeskItem } from "../store";

// `ends` is set on arrow nodes: where the arrow is drawn now, in board coordinates.
export type DeskNodeData = {
	item: DeskItem;
	ends?: { from: Point; to: Point };
};
export type DeskNode = Node<DeskNodeData>;
export type DeskNodeProps = NodeProps<DeskNode>;
