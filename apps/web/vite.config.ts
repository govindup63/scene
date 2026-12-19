import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const serverUrl = process.env.SCENE_SERVER_URL ?? "http://localhost:3000";
const port = Number(process.env.SCENE_WEB_PORT ?? 5173);

export default defineConfig({
	plugins: [react(), tailwindcss()],
	server: {
		port,
		strictPort: true,
		proxy: {
			"/api": { target: serverUrl, changeOrigin: false },
			"/collab": { target: serverUrl, ws: true, changeOrigin: false },
		},
	},
});
