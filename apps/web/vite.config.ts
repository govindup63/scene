import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const serverUrl = "http://localhost:3000";

export default defineConfig({
	plugins: [react(), tailwindcss()],
	server: {
		port: 5173,
		strictPort: true,
		proxy: {
			"/api": { target: serverUrl, changeOrigin: false },
			"/collab": { target: serverUrl, ws: true, changeOrigin: false },
		},
	},
});
