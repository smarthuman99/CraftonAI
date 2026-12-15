import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
export default defineConfig({
  root: fileURLToPath(new URL("./", import.meta.url)),
  plugins: [
    react(),
    {
      name: "portal-font-license",
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "assets/OFL.txt",
          source: readFileSync(new URL("./fonts/OFL.txt", import.meta.url))
        });
      }
    }
  ],
  publicDir: false,
  build: { outDir: "../tmp/partner-site", emptyOutDir: true, sourcemap: false, assetsDir: "assets" }
});
