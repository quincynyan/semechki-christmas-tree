import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
	devtools: {
		// Remove this `apply` property to enable devtools for build as well
		apply: "serve",
		embeddedVisibility: "passive"
	},
	plugins: [react(), tailwindcss()]
});
