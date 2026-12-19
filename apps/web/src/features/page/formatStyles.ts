import { type ElementType, FORMATS, type FormatId } from "@scene/script";

// The page's font size is one script line (12 pt at 100%), so 1em is a line and 1ch, in the
// monospace face, is one column (a tenth of an inch). Both follow the zoom.
export function formatStyles(): string {
	const rules: string[] = [];
	for (const id of Object.keys(FORMATS) as FormatId[]) {
		const elements = FORMATS[id].elements;
		for (const type of Object.keys(elements) as ElementType[]) {
			const layout = elements[type];
			rules.push(
				`.script-page[data-format="${id}"] p[data-element="${type}"]{` +
					`margin-left:${layout.indent}ch;` +
					`max-width:${layout.width}ch;` +
					`margin-top:${layout.blankLinesBefore}em;` +
					`text-transform:${layout.uppercase ? "uppercase" : "none"};` +
					`text-align:${layout.align}}`,
			);
		}
	}
	// More specific than the rules above, so the first line of the script and of each new page
	// sits on the top margin, as layout() puts it.
	rules.push(
		".script-page[data-format] > p:first-child{margin-top:0}",
		".script-page[data-format] .page-break + p[data-element]{margin-top:0}",
	);
	return rules.join("\n");
}
