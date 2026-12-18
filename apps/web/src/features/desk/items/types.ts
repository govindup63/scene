import type { Node, NodeProps } from "@xyflow/react";
import type { DeskItem } from "../store";

export type DeskNodeData = { item: DeskItem };
export type DeskNode = Node<DeskNodeData>;
export type DeskNodeProps = NodeProps<DeskNode>;
