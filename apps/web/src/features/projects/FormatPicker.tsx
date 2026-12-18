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
			<legend className="mb-1.5 text-sm font-medium text-ink-soft">
				Format
			</legend>
			<div className="grid grid-cols-2 gap-2">
				{formats.map((format) => (
					<label
						key={format.value}
						className="flex cursor-pointer items-start gap-2.5 rounded-md border border-rule bg-sheet px-3 py-2.5 has-checked:border-accent has-checked:bg-accent-soft"
					>
						<input
							type="radio"
							name={name}
							value={format.value}
							checked={value === format.value}
							onChange={() => onChange(format.value)}
							className="mt-1 accent-accent"
						/>
						<span className="flex flex-col">
							<span className="text-sm font-medium text-ink">
								{format.label}
							</span>
							<span className="text-xs text-muted">{format.description}</span>
						</span>
					</label>
				))}
			</div>
		</fieldset>
	);
}
