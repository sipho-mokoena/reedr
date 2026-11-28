import { crx } from "@crxjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite-plus";
import manifest from "./manifest.config.ts";

export default defineConfig({
  plugins: [react(), tailwindcss(), crx({ manifest })],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: { port: 5173, strictPort: true, cors: true },
  build: {
    target: "es2023",
    // The offscreen page is not in the manifest (it is created at run time), so it is an extra entry.
    rollupOptions: { input: { offscreen: "src/offscreen/index.html" } },
  },
  test: { environment: "node", include: ["tests/**/*.test.{ts,tsx}"] },
});
