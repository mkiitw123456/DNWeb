// node previews/build-seasons.mjs [destination.html]
// Create one offline, read-only gallery using the same two components as the admin console.
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { PNG } from "pngjs";
import { thumbnail } from "../build/brand-images.js";
import { dirname, resolve } from "node:path";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const outputPath = resolve(process.argv[2] || ".local/season-preview.html");
const logo = thumbnail(PNG.sync.read(readFileSync("public/ddstar-logo-blue-v2.png")), 96);
const bundle = await build({
  configFile: false,
  publicDir: false,
  envDir: false,
  plugins: [
    react(),
    {
      name: "isolated-gallery",
      load(id) {
        if (id.replaceAll("\\", "/").endsWith("/src/api.js")) {
          return "export async function performRequest(){throw new Error('Offline preview')} export const apiRequest=performRequest, initialSession=null, trackWrite=performRequest";
        }
      },
    },
  ],
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    __PREVIEW_LOGO__: JSON.stringify("data:image/png;base64," + logo.toString("base64")),
  },
  build: {
    write: false,
    minify: true,
    lib: { entry: "previews/SeasonGallery.jsx", name: "SeasonGallery", formats: ["iife"] },
  },
});
const files = [bundle].flat().flatMap((r) => r.output);
const script = files.find((f) => f.type === "chunk" && f.isEntry).code;
const styles = files
  .filter((f) => f.fileName.endsWith(".css"))
  .map((f) => f.source)
  .join("\n");
const html = `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; script-src 'unsafe-inline'; style-src 'unsafe-inline';">
<title>DDStar · 四季與節慶動態預覽</title><style>${styles}</style></head>
<body><div id="root"></div><script>${script.replace(/<\/script/gi, "<\\/script")}</script></body></html>`;
mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, html);
console.log("Gallery:", outputPath, Math.round(Buffer.byteLength(html) / 1024), "KiB");
