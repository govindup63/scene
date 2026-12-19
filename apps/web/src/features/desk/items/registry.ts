import type { NodeTypes } from "@xyflow/react";
import { CharacterFrameNode } from "../../characters/frame";
import { ArrowNode } from "./ArrowNode";
import { AttachmentNode } from "./AttachmentNode";
import { AudioNode } from "./AudioNode";
import { DrawingNode } from "./DrawingNode";
import { ImageNode } from "./ImageNode";
import { LinkNode } from "./LinkNode";
import { TextNode } from "./TextNode";

// One React Flow node type per board item type. Items whose type has no entry here are not drawn
// on the board.
export const deskNodeTypes: NodeTypes = {
	text: TextNode,
	image: ImageNode,
	audio: AudioNode,
	link: LinkNode,
	attachment: AttachmentNode,
	drawing: DrawingNode,
	character: CharacterFrameNode,
	arrow: ArrowNode,
};
