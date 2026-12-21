import { Button } from "../../components/Button";

export type UnprintableLines = { text: string; characters: string[] }[];

const SHOWN = 5;

// Said before a PDF is made from text that Courier, the PDF's only font, cannot draw: which lines,
// and the choice to make it anyway or not.
export function UnprintableNotice({
	lines,
	onCancel,
	onExport,
}: {
	lines: UnprintableLines;
	onCancel: () => void;
	onExport: () => void;
}) {
	const rest = lines.length - SHOWN;
	return (
		<div className="flex flex-col gap-3">
			<p className="text-body text-ink">
				This version of Scene makes PDFs in Courier, which covers Latin text
				only. {lines.length === 1 ? "This line has" : "These lines have"}{" "}
				characters it cannot draw, and they would print as question marks:
			</p>
			<ul className="flex flex-col gap-1 rounded-card border border-rule bg-raised px-3 py-2">
				{lines.slice(0, SHOWN).map((line, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: the same text can be on two lines
					<li key={index} className="truncate font-script text-small text-ink">
						{line.text}
					</li>
				))}
			</ul>
			{rest > 0 ? (
				<p className="text-small text-muted">
					And {rest} more {rest === 1 ? "line" : "lines"}.
				</p>
			) : null}
			<div className="flex justify-end gap-2">
				<Button onClick={onCancel}>Cancel</Button>
				<Button variant="primary" onClick={onExport}>
					Export anyway
				</Button>
			</div>
		</div>
	);
}
