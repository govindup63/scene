import * as Toast from "@radix-ui/react-toast";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useState,
} from "react";
import { IconButton } from "./IconButton";

// A plain notice has no icon; success and errors are marked so they read at a glance.
export type ToastTone = "info" | "success" | "error";

type Show = (message: string, tone?: ToastTone) => void;

const ToastContext = createContext<Show>(() => {});

// Radix makes every toast the top dismissable layer, so Escape would close a notice before the
// dialog someone is working in. With focus in a dialog the toast keeps the key and marks it, and
// the dialog closes on it instead (see Dialog.tsx).
const passedOn = new WeakSet<Event>();

export function escapeLeftByToast(event: Event) {
	return passedOn.has(event);
}

export function useToast() {
	return useContext(ToastContext);
}

const icons = {
	success: <CircleCheck size={16} strokeWidth={1.5} className="text-ok" />,
	error: <CircleAlert size={16} strokeWidth={1.5} className="text-danger" />,
};

export function ToastProvider({ children }: { children: ReactNode }) {
	const [toasts, setToasts] = useState<
		{ id: number; message: string; tone: ToastTone }[]
	>([]);
	const show = useCallback<Show>((message, tone = "info") => {
		setToasts((current) => [
			...current,
			{ id: Date.now() + Math.random(), message, tone },
		]);
	}, []);
	return (
		<Toast.Provider duration={6000} label="Notification">
			<ToastContext.Provider value={show}>{children}</ToastContext.Provider>
			{toasts.map((toast) => (
				<Toast.Root
					key={toast.id}
					type={toast.tone === "error" ? "foreground" : "background"}
					data-tone={toast.tone}
					onEscapeKeyDown={(event) => {
						const target = event.target;
						if (
							target instanceof Element &&
							target.closest('[role="dialog"], [role="alertdialog"]')
						) {
							event.preventDefault();
							passedOn.add(event);
						}
					}}
					onOpenChange={(open) => {
						if (!open)
							setToasts((current) => current.filter((t) => t.id !== toast.id));
					}}
					className="layer-raised flex animate-enter items-start gap-2.5 py-2.5 pr-2 pl-3.5 data-[swipe=move]:translate-x-(--radix-toast-swipe-move-x) data-[swipe=cancel]:translate-x-0 data-[swipe=cancel]:transition-transform data-[swipe=cancel]:duration-menu"
				>
					{toast.tone === "info" ? null : (
						<span aria-hidden className="flex h-7 items-center">
							{icons[toast.tone]}
						</span>
					)}
					<Toast.Description className="flex-1 py-1 text-body">
						{toast.message}
					</Toast.Description>
					<Toast.Close asChild>
						<IconButton
							label="Dismiss"
							shortcut="Escape"
							size="sm"
							tooltipSide="top"
							icon={<X size={16} strokeWidth={1.5} />}
						/>
					</Toast.Close>
				</Toast.Root>
			))}
			<Toast.Viewport className="fixed right-4 bottom-4 z-toast m-0 flex w-96 max-w-[calc(100vw-2rem)] list-none flex-col gap-2 p-0 outline-none" />
		</Toast.Provider>
	);
}
