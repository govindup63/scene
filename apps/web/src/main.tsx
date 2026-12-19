import { QueryClient } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { isApiError } from "./lib/api";
import { Providers } from "./providers";
import { AppRoutes } from "./router";
import "@fontsource/courier-prime/400.css";
import "@fontsource/courier-prime/400-italic.css";
import "@fontsource/courier-prime/700.css";
import "@fontsource/courier-prime/700-italic.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "./styles/app.css";

const queryClient = new QueryClient({
	defaultOptions: {
		queries: {
			staleTime: 30_000,
			// Retrying cannot change a 4xx answer, only a dropped connection or a server error.
			retry: (failureCount, error) =>
				failureCount < 2 &&
				!(isApiError(error) && error.status >= 400 && error.status < 500),
		},
	},
});

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

createRoot(root).render(
	<StrictMode>
		<BrowserRouter>
			<Providers queryClient={queryClient}>
				<AppRoutes />
			</Providers>
		</BrowserRouter>
	</StrictMode>,
);
