import { ArrowUp, Square } from "lucide-react";
import {
	type FormEvent,
	type KeyboardEvent,
	type RefObject,
	useEffect,
	useId,
	useLayoutEffect,
} from "react";
import { IconButton } from "../../../components/IconButton";
import { takeAskFocus } from "../shortcut";

// One line that grows to four (DESIGN.md, The Reader, Asking): 20 px lines, 6 px padding above
// and below, and the border.
const MAX_HEIGHT = 4 * 20 + 2 * 6 + 2;

const icon = { size: 16, strokeWidth: 1.5 } as const;

export function AskField({
	value,
	onChange,
	onSend,
	onStop,
	busy,
	disabled = false,
	onEscape,
	fieldRef,
	placeholder = "Ask about your script",
	label = "Ask the Reader",
	className = "",
}: {
	value: string;
	onChange: (value: string) => void;
	onSend: (question: string) => void;
	onStop: () => void;
	busy: boolean;
	disabled?: boolean;
	// Escape gives the keyboard back to the script, where there is one.
	onEscape?: () => void;
	fieldRef: RefObject<HTMLTextAreaElement | null>;
	// An interview asks the character instead.
	placeholder?: string;
	label?: string;
	className?: string;
}) {
	const id = useId();

	// biome-ignore lint/correctness/useExhaustiveDependencies: measures again as the text changes
	useLayoutEffect(() => {
		const field = fieldRef.current;
		if (!field) return;
		field.style.height = "auto";
		field.style.height = `${Math.min(field.scrollHeight + 2, MAX_HEIGHT)}px`;
	}, [value, fieldRef]);

	useEffect(() => takeAskFocus(() => fieldRef.current?.focus()), [fieldRef]);

	function send(event?: FormEvent) {
		event?.preventDefault();
		if (busy || disabled || !value.trim()) return;
		onSend(value);
		onChange("");
	}

	function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
		if (
			event.key === "Enter" &&
			!event.shiftKey &&
			!event.nativeEvent.isComposing
		) {
			event.preventDefault();
			send();
		} else if (event.key === "Escape" && onEscape) {
			onEscape();
		}
	}

	return (
		<form
			onSubmit={send}
			className={`flex shrink-0 items-end gap-2 ${className}`}
		>
			<label htmlFor={id} className="sr-only">
				{label}
			</label>
			<textarea
				id={id}
				ref={fieldRef}
				rows={1}
				value={value}
				disabled={disabled}
				placeholder={placeholder}
				onChange={(event) => onChange(event.target.value)}
				onKeyDown={onKeyDown}
				className="field-control min-h-8 resize-none overflow-y-auto"
			/>
			{/* One button that changes, so focus stays on it when sending turns into stopping. */}
			<IconButton
				type={busy ? "button" : "submit"}
				label={busy ? "Stop" : "Send"}
				shortcut={busy ? undefined : "Enter"}
				tooltipSide="top"
				variant="secondary"
				icon={busy ? <Square {...icon} /> : <ArrowUp {...icon} />}
				disabled={!busy && (disabled || !value.trim())}
				onClick={busy ? onStop : undefined}
			/>
		</form>
	);
}
