import * as Toast from "@radix-ui/react-toast";
import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useState,
} from "react";

const ToastContext = createContext<(message: string) => void>(() => {});

export function useToast() {
	return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
	const [toasts, setToasts] = useState<{ id: number; message: string }[]>([]);
	const show = useCallback((message: string) => {
		setToasts((current) => [
			...current,
			{ id: Date.now() + Math.random(), message },
		]);
	}, []);
	return (
		<Toast.Provider duration={6000} label="Notification">
			<ToastContext.Provider value={show}>{children}</ToastContext.Provider>
			{toasts.map((toast) => (
				<Toast.Root
					key={toast.id}
					onOpenChange={(open) => {
						if (!open)
							setToasts((current) => current.filter((t) => t.id !== toast.id));
					}}
					className="flex items-start gap-4 rounded-md border border-rule bg-sheet px-4 py-3 text-sm text-ink shadow-md"
				>
					<Toast.Description className="flex-1">
						{toast.message}
					</Toast.Description>
					<Toast.Close
						aria-label="Dismiss"
						className="text-muted hover:text-ink"
					>
						×
					</Toast.Close>
				</Toast.Root>
			))}
			<Toast.Viewport className="fixed right-4 bottom-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2" />
		</Toast.Provider>
	);
}
