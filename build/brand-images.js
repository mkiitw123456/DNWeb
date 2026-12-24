import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PNG } from "pngjs";

// Build-only area resampling. Weight colors by alpha to protect the transparent
// edges of the logo and the thin rays of the star on both dark and light themes.
export function thumbnail(image, width) {
  const height = Math.round(image.height * width / image.width);
  const out = new PNG({ width, height });
  const dx = image.width / width, dy = image.height / height;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const x1 = x * dx, x2 = Math.min(image.width, (x + 1) * dx);
      const y1 = y * dy, y2 = Math.min(image.height, (y + 1) * dy);
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = Math.floor(y1); sy < y2; sy++) {
        const row = Math.min(y2, sy + 1) - Math.max(y1, sy);
        for (let sx = Math.floor(x1); sx < x2; sx++) {
          const i = (sy * image.width + sx) * 4;
          const alpha = image.data[i+3] * row * (Math.min(x2, sx + 1) - Math.max(x1, sx));
          r += image.data[i] * alpha;
          g += image.data[i+1] * alpha;
          b += image.data[i+2] * alpha;
          a += alpha;
        }
      }
      const i = (y * width + x) * 4;
      out.data[i] = a ? Math.round(r / a) : 0;
      out.data[i+1] = a ? Math.round(g / a) : 0;
      out.data[i+2] = a ? Math.round(b / a) : 0;
      out.data[i+3] = Math.round(a / (dx * dy));
    }
  }
  return PNG.sync.write(out);
}

// Original files stay in public/ for existing links and local development.
export function brandImages() {
  const files = [];
  const urls = {};
  return {
    name: "ddstar-brand-images",
    config(config, { command }) {
      function variants(filename, sizes) {
        const image = command === "build"
          ? PNG.sync.read(readFileSync(resolve(config.root || ".", "public", filename)))
          : null;
        for (const [name, width] of Object.entries(sizes)) {
          urls[name] = "/" + filename;
          if (!image) continue;
          const source = thumbnail(image, width);
          const hash = createHash("sha256").update(source).digest("hex").slice(0, 16);
          const fileName = "assets/brand/" + name + "-" + hash + ".png";
          files.push({ type: "asset", fileName, source });
          urls[name] = "/" + fileName;
        }
      }
      variants("ddstar-logo-blue-v2.png", { icon: 48, brandLogo: 176, loadingLogo: 464 });
      variants("ddstar-reward-star.png", { walletStar: 80, rewardStar: 252 });
      return { define: { __DDSTAR_BRAND__: JSON.stringify(urls) } };
    },
    buildStart() {
      for (const file of files) this.emitFile(file);
    },
    transformIndexHtml() {
      return [{ tag: "link", attrs: { rel: "icon", type: "image/png", href: urls.icon }, injectTo: "head" }];
    },
  };
}
