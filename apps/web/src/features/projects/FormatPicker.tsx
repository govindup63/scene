import type { ProjectFormat } from "../../lib/api-types";
import { formats } from "./formats";

export function FormatPicker({
	value,
	onChange,
	name,
}: {
	value: ProjectFormat;
	onChange: (format: ProjectFormat) => void;
	name: string;
}) {
	return (
		<fieldset className="flex flex-col gap-2">
			<legend className="mb-1.5 text-label text-ink">Format</legend>
			<div className="grid grid-cols-2 gap-2">
				{formats.map((format) => (
					<label key={format.value} className="choice-card">
						<input
							type="radio"
							name={name}
							value={format.value}
							checked={value === format.value}
							onChange={() => onChange(format.value)}
						/>
						<span className="flex flex-col">
							<span className="text-label text-ink">{format.label}</span>
							<span className="text-small text-muted">
								{format.description}
							</span>
						</span>
					</label>
				))}
			</div>
		</fieldset>
	);
}
