import type { TitlePage } from "@scene/script";
import { useEffect, useId, useState } from "react";
import type * as Y from "yjs";
import { inputClass, Modal } from "../../components/ui";

const FIELDS: { key: keyof TitlePage; label: string; multiline?: boolean }[] = [
	{ key: "title", label: "Title" },
	{ key: "credit", label: "Credit" },
	{ key: "authors", label: "Written by" },
	{ key: "source", label: "Based on" },
	{ key: "draftDate", label: "Draft date" },
	{ key: "contact", label: "Contact", multiline: true },
];

export function titlePageMap(doc: Y.Doc): Y.Map<string> {
	return doc.getMap<string>("titlePage");
}

export function readTitlePage(doc: Y.Doc): TitlePage {
	const map = titlePageMap(doc);
	const page: TitlePage = {};
	for (const { key } of FIELDS) {
		const value = map.get(key);
		if (value?.trim()) page[key] = value;
	}
	return page;
}

export function replaceTitlePage(doc: Y.Doc, page: TitlePage) {
	const map = titlePageMap(doc);
	doc.transact(() => {
		for (const { key } of FIELDS) {
			const value = page[key];
			if (value) map.set(key, value);
			else map.delete(key);
		}
	});
}

function useTitlePage(doc: Y.Doc): TitlePage {
	const [page, setPage] = useState(() => readTitlePage(doc));
	useEffect(() => {
		const map = titlePageMap(doc);
		const update = () => {
			const next: TitlePage = {};
			for (const { key } of FIELDS) {
				const value = map.get(key);
				if (value !== undefined) next[key] = value;
			}
			setPage(next);
		};
		update();
		map.observe(update);
		return () => map.unobserve(update);
	}, [doc]);
	return page;
}

function Field({
	label,
	value,
	multiline,
	readOnly,
	onChange,
}: {
	label: string;
	value: string;
	multiline?: boolean;
	readOnly: boolean;
	onChange: (value: string) => void;
}) {
	const id = useId();
	return (
		<div className="flex flex-col gap-1.5">
			<label htmlFor={id} className="text-sm font-medium text-ink-soft">
				{label}
			</label>
			{multiline ? (
				<textarea
					id={id}
					rows={3}
					value={value}
					readOnly={readOnly}
					onChange={(event) => onChange(event.target.value)}
					className={inputClass}
				/>
			) : (
				<input
					id={id}
					value={value}
					readOnly={readOnly}
					onChange={(event) => onChange(event.target.value)}
					className={inputClass}
				/>
			)}
		</div>
	);
}

export function TitlePageEditor({
	doc,
	open,
	onOpenChange,
	readOnly,
}: {
	doc: Y.Doc;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	readOnly: boolean;
}) {
	const page = useTitlePage(doc);
	return (
		<Modal
			open={open}
			onOpenChange={onOpenChange}
			title="Title page"
			description={
				readOnly
					? "You can read the title page; only editors can change it."
					: "Printed as the first page of the PDF. Changes save as you type."
			}
		>
			<div className="flex flex-col gap-4">
				{FIELDS.map(({ key, label, multiline }) => (
					<Field
						key={key}
						label={label}
						value={page[key] ?? ""}
						multiline={multiline}
						readOnly={readOnly}
						onChange={(value) => titlePageMap(doc).set(key, value)}
					/>
				))}
			</div>
		</Modal>
	);
}
