import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import rsc from "@vitejs/plugin-rsc";
import { defineConfig } from "vite";
import { drawnWith, pagesInTheBrowser } from "./vite/pages";

/** Laravel shows the result: `npm run build` puts it into backend/public/frontend, next to Laravel's own files. */
const out = fileURLToPath(new URL("../backend/public/frontend", import.meta.url));

export default defineConfig({
  base: "/frontend/",
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  plugins: [react(), pagesInTheBrowser(out), rsc({ entries: { rsc: "./src/platform/entry.pages.tsx" }, rscCssTransform: false, clientChunks: drawnWith })],
  build: { target: "es2022", cssCodeSplit: false, chunkSizeWarningLimit: 1500 },
});
