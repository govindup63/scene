import {
	type FocusEvent,
	type Ref,
	useImperativeHandle,
	useLayoutEffect,
	useRef,
} from "react";
import * as Y from "yjs";
import { useYText } from "../store";

type Selection = [Y.RelativePosition, Y.RelativePosition];

// A plain auto-growing textarea bound to a Y.Text. The element is uncontrolled so React never
// resets the caret; remote edits are written in directly and the caret is kept through relative
// positions.
export function BoundTextarea({
	text,
	label,
	readOnly,
	onChange,
	onBlur,
	className = "",
	placeholder,
	ref,
}: {
	text: Y.Text;
	label: string;
	readOnly: boolean;
	onChange: (value: string) => void;
	onBlur?: (event: FocusEvent<HTMLTextAreaElement>) => void;
	className?: string;
	placeholder?: string;
	ref?: Ref<HTMLTextAreaElement>;
}) {
	const value = useYText(text);
	const element = useRef<HTMLTextAreaElement>(null);
	const selection = useRef<Selection | null>(null);
	// The handle is read after mount, when the element exists.
	useImperativeHandle(ref, () => element.current as HTMLTextAreaElement, []);

	function remember() {
		const el = element.current;
		if (!el || el.ownerDocument.activeElement !== el) return;
		selection.current = [
			Y.createRelativePositionFromTypeIndex(text, el.selectionStart),
			Y.createRelativePositionFromTypeIndex(text, el.selectionEnd),
		];
	}

	useLayoutEffect(() => {
		const el = element.current;
		if (!el) return;
		if (el.value !== value) {
			const focused = el.ownerDocument.activeElement === el;
			el.value = value;
			const doc = text.doc;
			if (focused && selection.current && doc) {
				const [start, end] = selection.current.map(
					(position) =>
						Y.createAbsolutePositionFromRelativePosition(position, doc)
							?.index ?? value.length,
				);
				el.setSelectionRange(start ?? value.length, end ?? value.length);
			}
		}
		el.style.height = "auto";
		el.style.height = `${el.scrollHeight}px`;
	}, [value, text]);

	return (
		<textarea
			ref={element}
			aria-label={label}
			defaultValue={value}
			readOnly={readOnly}
			rows={1}
			placeholder={placeholder}
			spellCheck
			className={`block w-full resize-none overflow-hidden bg-transparent outline-none ${className}`}
			onInput={(event) => {
				onChange(event.currentTarget.value);
				remember();
			}}
			onSelect={remember}
			onKeyUp={remember}
			onFocus={remember}
			onBlur={onBlur}
		/>
	);
}
