import { type ElementType, FORMATS, type FormatId } from "@scene/script";

// The page uses a 12 pt monospace font, so 1ch is one column (a tenth of an inch) and each
// blank line is 12pt.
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
					`margin-top:${layout.blankLinesBefore * 12}pt;` +
					`text-transform:${layout.uppercase ? "uppercase" : "none"};` +
					`text-align:${layout.align}}`,
			);
		}
	}
	// Same specificity as the rules above and later in the sheet, so the first line wins.
	rules.push(".script-page[data-format] > p:first-child{margin-top:0}");
	return rules.join("\n");
}
