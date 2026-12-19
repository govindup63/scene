import { Monitor, Moon, Sun } from "lucide-react";
import { setThemeChoice, useTheme } from "../lib/theme";
import { Segmented } from "./Segmented";

const icon = { size: 16, strokeWidth: 1.5 } as const;

export function ThemeSwitch({ className = "" }: { className?: string }) {
	const theme = useTheme();
	return (
		<Segmented
			label="Theme"
			size="sm"
			className={className}
			value={theme.choice}
			onValueChange={setThemeChoice}
			options={[
				{ value: "light", label: "Light", icon: <Sun {...icon} /> },
				{ value: "dark", label: "Dark", icon: <Moon {...icon} /> },
				{
					value: "system",
					label: "System",
					icon: <Monitor {...icon} />,
					tooltip: `System (${theme.resolved})`,
				},
			]}
		/>
	);
}
