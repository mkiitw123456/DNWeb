import {
  constellationById,
  constellationsByTier,
  tierFromRate,
} from "../shared/constellation-catalog.js";
const colors = ["#8bc7ff", "#f3cd83", "#ff878e", "#7ff5dd"],
  levels = ["藍卡", "金卡", "紅卡", "上古"],
  tiers = ["common", "rare", "legend", "ancient"];
const clip = (x) => Math.min(1, Math.max(0, x));
export function createReelPainter(c) {
  const decks = Array.from({ length: 10 }, () =>
    Array.from({ length: 32 }, () => {
      const pool = constellationsByTier.get(tierFromRate(Math.random()).id);
      return pool[Math.floor(Math.random() * pool.length)];
    }),
  );
  function rect(x, y, w, h, r, fill, stroke) {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (stroke) {
      c.strokeStyle = stroke;
      c.stroke();
    }
  }
  function label(str, x, y, size, color, align = "left") {
    c.textAlign = align;
    c.fillStyle = color;
    c.font = size + 'px "Microsoft JhengHei", sans-serif';
    c.fillText(str, x, y);
  }
  function back(x, y, entry, tier) {
    const col = colors[tier];
    c.save();
    c.translate(x, y);
    const g = c.createLinearGradient(-65, -90, 65, 90);
    g.addColorStop(0, "#24334a");
    g.addColorStop(0.48, "#101a30");
    g.addColorStop(1, "#26364c");
    rect(-61, -83, 122, 166, 7, g, col);
    rect(-56, -78, 112, 156, 5, null, col + "88");
    c.strokeStyle = col + "80";
    c.beginPath();
    c.ellipse(0, 0, 43, 55, -0.28, 0, 2 * Math.PI);
    c.stroke();
    c.beginPath();
    c.arc(0, 0, 38, 0, 2 * Math.PI);
    c.stroke();
    const pts = entry.starMap.map(([a, b]) => [(a - 0.5) * 78, (b - 0.5) * 88]);
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.strokeStyle = col;
    c.stroke();
    for (const [x, y] of pts) {
      c.fillStyle = col;
      c.beginPath();
      c.arc(x, y, 2.8, 0, 7);
      c.fill();
    }
    label("✦", 0, -60, 10, col, "center");
    label("✧", 0, 72, 12, col, "center");
    c.restore();
  }
  return function paint(t, stop, results, pictures, portrait) {
    const width = portrait ? 516 : 1280,
      height = portrait ? 1540 : 720;
    c.save();
    c.scale(c.canvas.width / width, c.canvas.height / height);
    const bg = c.createRadialGradient(630, 340, 20, 630, 340, 780);
    bg.addColorStop(0, "#1b3049");
    bg.addColorStop(1, "#080d1a");
    c.fillStyle = bg;
    c.fillRect(0, 0, width, height);
    for (let k = 1; k < 170; k++) {
      const x = (k * 793) % width,
        y = (k * k * 53) % height;
      c.fillStyle = k % 5 ? "#899bb459" : "#d5dbfc9a";
      c.fillRect(x, y, 1.4, 1.4);
    }
    label("DDStar  /  觀星台", 36, 37, 16, "#a8b8cf");
    label("星卡十連抽", 34, 80, 32, "#f2eee5");
    let opened = 0;
    for (let i = 0; i < 10; i++) {
      const result = results?.[i];
      const entry = constellationById.get(result?.constellationId);
      const columns = portrait ? 2 : 5;
      const x = (portrait ? 21 : 36) + (i % columns) * 244,
        y = 110 + Math.floor(i / columns) * 279;
      const local = t - 0.55 - i * 0.2;
      const time =
        local - (local > 1.875 ? Math.min(local - 1.875, stop.extension) : 0);
      const final = tiers.indexOf(entry?.tier),
        base = tiers.indexOf(result?.baseTier ?? entry?.tier);
      const up = base !== final,
        shake = time - 3.95;
      const flip = entry ? clip((time - (up ? 4.74 : 4.0)) / 0.68) : 0,
        face = flip > 0.5;
      if (face) opened++;
      const color = colors[face || (up && shake > 0.2) ? final : base];
      rect(x, y, 230, 258, 10, "#101c2ddf", face ? color + "82" : "#47546b88");
      c.save();
      c.beginPath();
      c.roundRect(x + 2, y + 2, 226, 212, 8);
      c.clip();
      c.translate(x + 115, y + 108);
      let u = clip(time / 3.75);
      const coast = Math.max(0, Math.min(local - 1.875, stop.extension));
      const distance =
          12 * (u - Math.sin(u * 2 * Math.PI) / (2 * Math.PI)) + 6.4 * coast,
        center = Math.floor(distance);
      for (let j = center - 1; j <= center + 2; j++) {
        let d = j - distance;
        if (Math.abs(d) > 1.65) continue;
        c.save();
        c.translate(d * 150, 0);
        c.scale(
          1 - Math.min(1, Math.abs(d)) * 0.2,
          1 - Math.min(1, Math.abs(d)) * 0.12,
        );
        c.globalAlpha = 1 - clip(Math.abs(d)) * (0.55 + 0.45 * flip);
        if (entry && j === stop.landing) {
          if (up && shake > 0 && shake < 0.55)
            c.translate(
              Math.sin(shake * 86) * 6 * (1 - shake / 0.55),
              Math.cos(shake * 60) * 2,
            );
          c.scale(Math.max(0.035, Math.abs(Math.cos(flip * Math.PI))), 1);
          if (face) {
            rect(-64, -89, 128, 178, 6, color);
            c.save();
            c.beginPath();
            c.roundRect(-61, -86, 122, 172, 5);
            c.clip();
            const im = pictures.get(entry.id);
            if (im?.naturalWidth) {
              const sw = Math.min(im.width, (im.height * 122) / 172),
                sh = (sw * 172) / 122;
              c.drawImage(
                im,
                (im.width - sw) / 2,
                (im.height - sh) / 2,
                sw,
                sh,
                -61,
                -86,
                122,
                172,
              );
            } else {
              back(0, 0, entry, final);
            }
            c.restore();
          } else back(0, 0, entry, up && shake > 0.2 ? final : base);
        } else {
          const decoy = decks[i][((j % 32) + 32) % 32];
          back(0, 0, decoy, tiers.indexOf(decoy.tier));
        }
        c.restore();
      }
      if (up && shake > 0.18 && shake < 1.45) {
        let a = clip((shake - 0.18) / 1.27);
        c.globalAlpha = 1 - a;
        c.strokeStyle = color;
        c.lineWidth = 2.2;
        c.beginPath();
        c.ellipse(0, 0, 38 + 97 * a, 55 + 79 * a, -0.25, 0, 7);
        c.stroke();
        for (let k = 0; k < 18 + final * 6; k++) {
          let ang = k * 2.4,
            r = 32 + (k % 7) * 6 + a * 76;
          let px = Math.cos(ang) * r,
            py = Math.sin(ang) * r;
          c.fillStyle = color;
          c.fillRect(px, py, 3, 3);
        }
      }
      c.restore();
      label(
        face ? entry.name : "✧",
        x + 14,
        y + 239,
        face ? 18 : 16,
        face ? "#f2f1ea" : "#8190a8",
      );
      if (face) label(levels[final], x + 215, y + 238, 13, color, "right");
    }
    label(opened + "  /  10", width - 38, 71, 23, "#e2d5ad", "right");
    c.fillStyle = "#d6ba83";
    c.fillRect(36, height - 35, ((width - 72) * opened) / 10, 2);
    c.restore();
    return opened;
  };
}
