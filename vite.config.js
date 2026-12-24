import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { randomUUID } from "node:crypto";
import { brandImages } from "./build/brand-images.js";
const version = randomUUID();
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    brandImages(),
    react(),
    {
      name: "ddstar-build-version",
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "version.json",
          source: JSON.stringify({ version }),
        });
      },
    },
  ],
});
