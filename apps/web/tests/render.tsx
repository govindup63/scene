import { QueryClient } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { Providers } from "../src/providers";
import { AppRoutes } from "../src/router";

function LocationProbe() {
	const location = useLocation();
	return (
		<output data-testid="location">
			{location.pathname + location.search}
		</output>
	);
}

export function renderAt(path: string) {
	const queryClient = new QueryClient({
		defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
	});
	const result = render(
		<MemoryRouter initialEntries={[path]}>
			<Providers queryClient={queryClient}>
				<AppRoutes />
				<LocationProbe />
			</Providers>
		</MemoryRouter>,
	);
	return { ...result, queryClient };
}

export function currentLocation() {
	return screen.getByTestId("location").textContent;
}
