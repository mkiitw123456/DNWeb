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
  // Engrave the dial once. Each reel rotates the same geometry around its own card.
  const dial = new Path2D();
  for (const radius of [86, 96, 100]) {
    dial.moveTo(radius, 0);
    dial.arc(0, 0, radius, 0, 2 * Math.PI);
  }
  for (let tick = 0; tick < 72; tick++) {
    const angle = (tick * Math.PI) / 36;
    const inner = tick % 6 === 0 ? 87 : 93;
    dial.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
    dial.lineTo(Math.cos(angle) * 98, Math.sin(angle) * 98);
  }
  function illuminatedDial(clock, color, rank, active) {
    c.save();
    const glow = c.createRadialGradient(0, 0, 18, 0, 0, 151);
    glow.addColorStop(0, color + "78");
    glow.addColorStop(0.62, color + "56");
    glow.addColorStop(1, color + "00");
    c.globalAlpha = active ? 1 : 0.25;
    c.fillStyle = glow;
    c.fillRect(-114, -106, 228, 212);
    c.globalAlpha = active ? 0.88 : 0.34;
    c.strokeStyle = color;
    c.rotate(clock * 0.18);
    c.stroke(dial);
    if (active && rank >= 1) {
      c.rotate(-clock * 0.45);
      c.beginPath();
      c.ellipse(0, 0, 110, 68, -0.35, 0, Math.PI * 2);
      if (rank >= 2) c.ellipse(0, 0, 110, 68, 1.1, 0, Math.PI * 2);
      c.stroke();
    }
    c.restore();
  }
  function revealStars(age, rank, color) {
    const duration = 0.85 + rank * 0.16;
    if (age < 0 || age >= duration) return;
    const progress = age / duration;
    c.save();
    c.strokeStyle = color;
    c.fillStyle = color;
    c.globalAlpha = (1 - progress) ** 0.7;
    const count = 10 + rank * 8;
    for (let i = 0; i < count; i++) {
      // Stagger three waves slightly so the center keeps sending out new sparks.
      const phase = clip((progress - (i % 3) * .055) / .89);
      if (!phase) continue;
      const a = i * 2.4;
      const reach = 70 + (i % 7) * 10;
      const radius = reach * (1 - (1 - phase) ** 2);
      const tail = reach * (1 - (1 - Math.max(0,phase - .10)) ** 2);
      c.beginPath();
      c.moveTo(Math.cos(a)*tail, Math.sin(a)*tail);
      c.lineTo(Math.cos(a)*radius, Math.sin(a)*radius);
      c.lineWidth = 1.4 + rank * .35;
      c.stroke();
      const x = Math.cos(a) * radius,
        y = Math.sin(a) * radius;
      const r = (2 + (i % 3)) * (1 - progress * 0.55);
      c.beginPath();
      c.moveTo(x, y - r * 1.8);
      c.lineTo(x + r * 0.38, y - r * 0.32);
      c.lineTo(x + r, y);
      c.lineTo(x + r * 0.32, y + r * 0.32);
      c.lineTo(x, y + r * 1.8);
      c.lineTo(x - r * 0.32, y + r * 0.32);
      c.lineTo(x - r, y);
      c.lineTo(x - r * 0.32, y - r * 0.32);
      c.closePath();
      c.fill();
    }
    c.restore();
  }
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
  const previousTimes = Array(10).fill(-Infinity);
  const revealSounds = ["reelBlue", "reelGold", "reelRed", "reelAncient"];
  return function paint(t, stop, results, pictures, portrait, cue) {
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
      const flipStart = up ? 4.74 : 4.0;
      const flipDuration = up ? 1.42 : 0.82;
      const flip = entry ? clip((time - flipStart) / flipDuration) : 0;
      const turns = up ? 5 : 1;
      const rotation = flip * turns * Math.PI;
      const face = flip > 1 - 0.5 / turns;
      // Use the same reel clock as the artwork. Ignore missed cues after a hidden tab resumes.
      const previous = previousTimes[i];
      previousTimes[i] = time;
      if (cue && entry && time - previous < .22) {
        const crossed = at => previous < at && time >= at;
        if (crossed(3.75)) cue("reelStop");
        if (up && crossed(3.95)) cue("reelCharge");
        if (up && crossed(flipStart)) cue("reelFlip");
        if (crossed(flipStart + flipDuration * (1 - .5 / turns))) cue(revealSounds[final]);
      }
      if (face) opened++;
      const color = colors[face || (up && shake > 0.2) ? final : base];
      rect(x, y, 230, 258, 10, "#101c2ddf", face ? color + "82" : "#47546b88");
      c.save();
      c.beginPath();
      c.roundRect(x + 2, y + 2, 226, 212, 8);
      c.clip();
      c.translate(x + 115, y + 108);
      const awakened = Boolean(entry) && (face || (up && shake >= 0.2));
      illuminatedDial(
        local,
        awakened ? colors[final] : "#9fb5d1",
        final,
        awakened,
      );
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
          const lift = Math.sin(flip * Math.PI);
          const side = Math.sin(rotation);
          c.translate(side * 9, -lift * 8);
          c.rotate(side * .09);
          c.scale(1 + lift * .10, 1 + lift * .10);
          // Keep a lit spine visible when the card turns edge-on.
          if (Math.abs(side) > .12) {
            const edge = c.createLinearGradient(-5, 0, 5, 0);
            edge.addColorStop(0, "#263347");
            edge.addColorStop(.45, color);
            edge.addColorStop(.58, "#fff9eb");
            edge.addColorStop(1, "#364052");
            rect(-5 * side - 4, -82, 8, 164, 3, edge);
          }
          c.transform(Math.max(.018, Math.abs(Math.cos(rotation))), side * .11, 0, 1, 0, 0);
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
      if (entry)
        revealStars(
          time - flipStart - flipDuration * (1 - 0.5 / turns),
          final,
          colors[final],
        );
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
            r = (1 - (1 - a) ** 2) * (76 + (k % 7) * 6);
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
      if (up && shake >= 0.2)
        label(
          levels[base] + " → " + levels[final],
          x + 215,
          y + 252,
          12,
          colors[final],
          "right",
        );
      else if (face) label(levels[final], x + 215, y + 238, 13, color, "right");
    }
    label(opened + "  /  10", width - 38, 71, 23, "#e2d5ad", "right");
    c.fillStyle = "#d6ba83";
    c.fillRect(36, height - 35, ((width - 72) * opened) / 10, 2);
    c.restore();
    return opened;
  };
}

