import { memo, useEffect, useState } from "react";
import { api } from "../../../lib/api";
import { cardBody, cardClass, frameClass, ItemResizer } from "./ItemResizer";
import type { DeskNodeProps } from "./types";

export function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Board items do not store the file size, so ask the file route for one byte and read the total
// from Content-Range.
export function useFileSize(fileId: string): number | null {
	const [size, setSize] = useState<number | null>(null);
	useEffect(() => {
		const controller = new AbortController();
		fetch(api.files.url(fileId), {
			headers: { range: "bytes=0-0" },
			credentials: "include",
			signal: controller.signal,
		})
			.then((response) => {
				const total = response.headers.get("content-range")?.split("/")[1];
				const length = Number(total ?? response.headers.get("content-length"));
				if (Number.isFinite(length)) setSize(length);
				return response.body?.cancel();
			})
			.catch(() => {});
		return () => controller.abort();
	}, [fileId]);
	return size;
}

export function AttachmentLink({
	fileId,
	fileName,
}: {
	fileId: string;
	fileName: string;
}) {
	const size = useFileSize(fileId);
	return (
		<div className="flex min-w-0 items-center gap-3">
			<span
				aria-hidden="true"
				className="flex size-9 shrink-0 items-center justify-center rounded-control bg-ink/6 text-small font-semibold text-ink-2"
			>
				{fileName.split(".").pop()?.slice(0, 4).toUpperCase() || "FILE"}
			</span>
			<div className="min-w-0 flex-1">
				<p className="truncate text-label text-ink" title={fileName}>
					{fileName}
				</p>
				<p className="text-small text-ink-2 tabular-nums">
					{size === null ? "File" : formatBytes(size)} ·{" "}
					<a
						href={api.files.url(fileId)}
						download={fileName}
						className="nodrag nopan text-ink underline underline-offset-2"
					>
						Download
					</a>
				</p>
			</div>
		</div>
	);
}

export const AttachmentNode = memo(function AttachmentNode({
	id,
	data,
	selected,
}: DeskNodeProps) {
	const item = data.item;
	if (item.type !== "attachment") return null;
	return (
		<>
			<ItemResizer id={id} selected={selected} minWidth={180} minHeight={56} />
			<div
				className={`${cardClass} ${frameClass(selected)} ${cardBody} flex items-center`}
			>
				<AttachmentLink fileId={item.fileId} fileName={item.fileName} />
			</div>
		</>
	);
});
